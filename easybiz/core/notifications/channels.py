import hashlib
import hmac
import http.client
import json
import logging
import socket
from urllib.parse import urlparse

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection

from easybiz.core import crypto
from easybiz.core.contracts import DeliveryResult
from easybiz.core.notifications import commands
from easybiz.core.notifications.models import Webhook
from easybiz.core.notifications.webhooks import validate_webhook_url

logger = logging.getLogger(__name__)


class InAppChannel:
    """The in-app channel. The row IS the delivery — `notify()` writes the notif_notification
    row directly; this provider exists so the extension point advertises in-app as available."""

    key = "in_app"

    def deliver(self, *, target: str, subject: str, body: str, data: dict, html: str = "") -> DeliveryResult:
        return DeliveryResult(ok=True)


class EmailChannel:
    """Sends email through the tenant's own SMTP config (credentials decrypted per send)."""

    key = "email"

    def deliver(self, *, target: str, subject: str, body: str, data: dict, html: str = "") -> DeliveryResult:
        cfg = commands.get_channel_config("email")
        if cfg is None or not cfg.is_enabled:
            return DeliveryResult(ok=False, error="email not configured")
        opts = cfg.config or {}
        connection = get_connection(
            host=opts.get("host"),
            port=opts.get("port"),
            username=opts.get("username") or "",
            password=commands.channel_secret("email") or "",
            use_tls=opts.get("use_tls", True),
            timeout=settings.EASYBIZ_EMAIL_TIMEOUT,
        )
        from_addr = opts.get("from_addr") or "no-reply@easybiz.local"
        try:
            msg = EmailMultiAlternatives(subject, body, from_addr, [target], connection=connection)
            if html:
                msg.attach_alternative(html, "text/html")
            msg.send()
            return DeliveryResult(ok=True)
        except Exception as exc:  # noqa: BLE001 — surface any send error to the delivery ledger
            return DeliveryResult(ok=False, error=str(exc))


class LogChannel:
    """A trivial channel that logs the rendered message — proves 'add a class + config, no core
    change'. Not enabled by default; a tenant turns it on via channel config."""

    key = "log"

    def deliver(self, *, target: str, subject: str, body: str, data: dict, html: str = "") -> DeliveryResult:
        logger.info("[notify:log] to=%s subject=%s", target, subject)
        return DeliveryResult(ok=True)


def _http_post(url: str, pinned_ip: str, data: bytes, headers: dict, timeout: int) -> int:
    """POST to the vetted pinned IP while keeping SNI/cert/Host on the original hostname. Low-level
    http.client never follows redirects, so a 3xx comes back as its status (treated as failure)."""
    parsed = urlparse(url)
    conn = _PinnedHTTPSConnection(parsed.hostname, pinned_ip, timeout=timeout)
    path = (parsed.path or "/") + (f"?{parsed.query}" if parsed.query else "")
    try:
        conn.request("POST", path, body=data, headers=headers)
        return conn.getresponse().status
    finally:
        conn.close()


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host, pinned_ip, **kwargs):
        super().__init__(host, **kwargs)  # host drives Host header + SNI + cert verification
        self._pinned_ip = pinned_ip

    def connect(self):
        sock = socket.create_connection((self._pinned_ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


class WebhookChannel:
    """Delivers to a tenant-registered endpoint as an HMAC-signed POST. SSRF-validated at send time
    and connected to the pinned resolved IP (no re-resolution); redirects are not followed. Fails
    (rather than sending unsigned) when a configured secret can't be resolved."""

    key = "webhook"

    def deliver(self, *, target: str, subject: str, body: str, data: dict, html: str = "") -> DeliveryResult:
        try:
            pinned_ip = validate_webhook_url(target)
        except Exception as exc:  # noqa: BLE001
            return DeliveryResult(ok=False, error=str(exc))
        webhook_id = data.get("webhook_id")
        webhook = Webhook.objects.filter(id=webhook_id, is_active=True).first() if webhook_id else None
        if webhook_id and webhook is None:
            return DeliveryResult(ok=False, error="webhook not found or inactive")
        secret = None
        if webhook is not None and webhook.secret_enc:
            secret = crypto.decrypt(webhook.secret_enc)
            if secret is None:
                return DeliveryResult(ok=False, error="webhook secret unavailable")
        envelope = json.dumps(
            {"kind": data.get("kind"), "data": data.get("context", {}), "subject": subject, "body": body}
        ).encode()
        headers = {"Content-Type": "application/json"}
        if secret:
            headers["X-Easybiz-Signature"] = f"sha256={hmac.new(secret.encode(), envelope, hashlib.sha256).hexdigest()}"
        try:
            code = _http_post(target, pinned_ip, envelope, headers, settings.EASYBIZ_EMAIL_TIMEOUT)
        except Exception as exc:  # noqa: BLE001
            return DeliveryResult(ok=False, error=str(exc))
        ok = 200 <= code < 300
        return DeliveryResult(ok=ok, error=None if ok else f"status {code}")

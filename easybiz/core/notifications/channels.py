import hashlib
import hmac
import json
import logging
from urllib import error as urlerror
from urllib import request as urlrequest

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection

from easybiz.core.contracts import DeliveryResult
from easybiz.core.notifications import commands
from easybiz.core.notifications.webhooks import validate_webhook_url

logger = logging.getLogger(__name__)


class InAppChannel:
    """The in-app channel. The row IS the delivery — `notify()` writes the notif_notification
    row directly; this provider exists so the extension point advertises in-app as available."""

    key = "in_app"

    def deliver(self, *, target: str, subject: str, body: str, data: dict) -> DeliveryResult:
        return DeliveryResult(ok=True)


class EmailChannel:
    """Sends email through the tenant's own SMTP config (credentials decrypted per send)."""

    key = "email"

    def deliver(self, *, target: str, subject: str, body: str, data: dict) -> DeliveryResult:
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
            EmailMultiAlternatives(subject, body, from_addr, [target], connection=connection).send()
            return DeliveryResult(ok=True)
        except Exception as exc:  # noqa: BLE001 — surface any send error to the delivery ledger
            return DeliveryResult(ok=False, error=str(exc))


class LogChannel:
    """A trivial channel that logs the rendered message — proves 'add a class + config, no core
    change'. Not enabled by default; a tenant turns it on via channel config."""

    key = "log"

    def deliver(self, *, target: str, subject: str, body: str, data: dict) -> DeliveryResult:
        logger.info("[notify:log] to=%s subject=%s", target, subject)
        return DeliveryResult(ok=True)


class _NoRedirect(urlrequest.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # never follow redirects (SSRF: a 3xx must not bounce to an internal host)


def _http_post(url: str, data: bytes, headers: dict, timeout: int) -> int:
    opener = urlrequest.build_opener(_NoRedirect())
    req = urlrequest.Request(url, data=data, headers=headers, method="POST")
    try:
        with opener.open(req, timeout=timeout) as resp:
            return resp.getcode()
    except urlerror.HTTPError as exc:
        return exc.code


class WebhookChannel:
    """Delivers to a tenant-registered endpoint as an HMAC-signed POST. SSRF-validated at send time;
    redirects are not followed; the signing secret is resolved by the delivery's webhook id."""

    key = "webhook"

    def deliver(self, *, target: str, subject: str, body: str, data: dict) -> DeliveryResult:
        try:
            validate_webhook_url(target)
        except Exception as exc:  # noqa: BLE001
            return DeliveryResult(ok=False, error=str(exc))
        envelope = json.dumps(
            {"kind": data.get("kind"), "data": data.get("context", {}), "subject": subject, "body": body}
        ).encode()
        headers = {"Content-Type": "application/json"}
        secret = commands.webhook_secret(data.get("webhook_id")) if data.get("webhook_id") else None
        if secret:
            sig = hmac.new(secret.encode(), envelope, hashlib.sha256).hexdigest()
            headers["X-Easybiz-Signature"] = f"sha256={sig}"
        try:
            code = _http_post(target, envelope, headers, settings.EASYBIZ_EMAIL_TIMEOUT)
        except Exception as exc:  # noqa: BLE001
            return DeliveryResult(ok=False, error=str(exc))
        ok = 200 <= code < 300
        return DeliveryResult(ok=ok, error=None if ok else f"status {code}")

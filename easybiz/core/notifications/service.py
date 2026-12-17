from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime
from uuid import UUID

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection
from django.template import Context, Template

from easybiz.core.contracts import DeliveryResult
from easybiz.core.notifications import queries
from easybiz.core.notifications.enums import DeliveryStatus
from easybiz.core.notifications.kinds import get_kind
from easybiz.core.notifications.models import Delivery, Notification
from easybiz.core.users.models import User


def _render(template: str, context: dict) -> str:
    # autoescape off: the rendered text is stored as plain data and escaped once by the UI.
    return Template(template).render(Context(context, autoescape=False))


def _target_for(channel: str, user_id: UUID) -> str:
    if channel == "email":
        return User.objects.filter(id=user_id).values_list("email", flat=True).first() or ""
    return str(user_id)


def notify(
    user_ids: Iterable[UUID],
    kind: str,
    context: dict | None = None,
    *,
    link: str = "",
    schedule_at: datetime | None = None,
) -> list[Notification]:
    """Fan a notification out to each recipient's effective channels. In-app writes a
    notif_notification row directly; async channels (email, …) enqueue a notif_delivery."""
    spec = get_kind(kind)
    context = context or {}
    recipients = list(user_ids)
    if not recipients:
        return []
    # in-app is always available; async channels must be enabled for the tenant. Provider
    # resolution (registered channel class) is the worker's concern, not notify()'s.
    available = queries.enabled_channel_keys() | {"in_app"}
    effective = spec.default_channels & spec.allowed_channels & available
    title = _render(spec.title_template, context)
    body = _render(spec.body_template, context) if spec.body_template else ""
    status = DeliveryStatus.SCHEDULED if schedule_at else DeliveryStatus.PENDING
    created: list[Notification] = []
    for user_id in recipients:
        notification = None
        if "in_app" in effective:
            notification = Notification.objects.create(
                user_id=user_id, kind=kind, title=title, body=body, link=link, data=context
            )
            created.append(notification)
        for channel in sorted(effective - {"in_app"}):
            target = _target_for(channel, user_id)
            if not target:
                continue
            Delivery.objects.create(
                notification_id=notification.id if notification else None,
                channel=channel,
                target=target,
                status=status,
                scheduled_for=schedule_at,
                payload={"subject": title, "body": body, "data": context},
            )
    return created


def send_system(address: str, kind: str, context: dict | None = None) -> DeliveryResult:
    """Send an email via the PLATFORM email config (ours) — for bootstrap/operator sends where
    there is no tenant config (public schema / brand-new tenant). No delivery row is recorded."""
    spec = get_kind(kind)
    context = context or {}
    subject = _render(spec.title_template, context)
    body = _render(spec.body_template, context) if spec.body_template else ""
    cfg = settings.EASYBIZ_PLATFORM_EMAIL
    if not cfg.get("host"):
        return DeliveryResult(ok=False, error="platform email not configured")
    connection = get_connection(
        host=cfg["host"],
        port=cfg["port"],
        username=cfg["username"],
        password=cfg["password"],
        use_tls=cfg["use_tls"],
    )
    try:
        EmailMultiAlternatives(subject, body, cfg["from_addr"], [address], connection=connection).send()
        return DeliveryResult(ok=True)
    except Exception as exc:  # noqa: BLE001
        return DeliveryResult(ok=False, error=str(exc))

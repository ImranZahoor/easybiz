from __future__ import annotations

from uuid import UUID

from django.utils import timezone

from django.db import transaction

from easybiz.core import crypto
from easybiz.core.errors import DomainError
from easybiz.core.notifications.kinds import get_kind
from easybiz.core.notifications.models import (
    ChannelConfig,
    Notification,
    NotificationTemplate,
    Preference,
    Schedule,
    Webhook,
)
from easybiz.core.notifications.webhooks import validate_webhook_url


class NotificationNotFound(DomainError):
    """A notification that isn't the caller's own (maps to HTTP 404)."""

    def __init__(self) -> None:
        super().__init__("notification not found", 404)


def mark_read(user_id: UUID, notif_id: UUID) -> Notification:
    notification = Notification.objects.filter(id=notif_id, user_id=user_id).first()
    if notification is None:
        raise NotificationNotFound()
    if notification.read_at is None:
        notification.read_at = timezone.now()
        notification.save(update_fields=["read_at"])
    return notification


def mark_all_read(user_id: UUID) -> int:
    return Notification.objects.filter(user_id=user_id, read_at__isnull=True).update(
        read_at=timezone.now()
    )


def unread_count(user_id: UUID) -> int:
    return Notification.objects.filter(user_id=user_id, read_at__isnull=True).count()


def set_channel_config(channel: str, *, is_enabled: bool, config: dict, secret: str | None = None):
    """Create/update a channel's config; a provided secret is encrypted at rest."""
    row, _ = ChannelConfig.objects.get_or_create(channel=channel)
    row.is_enabled = is_enabled
    row.config = config or {}
    if secret is not None and secret != "":
        row.secret_enc = crypto.encrypt(secret)
    row.save()
    return row


def channel_secret(channel: str) -> str | None:
    """The decrypted secret for a channel (internal use only)."""
    row = ChannelConfig.objects.filter(channel=channel).first()
    if row is None or not row.secret_enc:
        return None
    return crypto.decrypt(row.secret_enc)


def get_channel_config(channel: str) -> ChannelConfig | None:
    """The channel config row (internal — used by channel providers to build connections)."""
    return ChannelConfig.objects.filter(channel=channel).first()


def get_tenant_timezone() -> str:
    from django.db import connection

    return getattr(connection.tenant, "timezone", "UTC") or "UTC"


def set_tenant_timezone(tz: str) -> None:
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

    from django.db import connection

    try:
        ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise DomainError(f"unknown timezone {tz!r}", 400) from exc
    tenant = connection.tenant
    tenant.timezone = tz
    tenant.save(update_fields=["timezone"])


def set_template(kind: str, channel: str, subject: str, body: str, html_body: str = ""):
    """Upsert a per-tenant template override for (kind, channel). Validates kind + channel."""
    spec = get_kind(kind)  # raises KindError (400) for an unknown kind
    if channel not in spec.allowed_channels:
        raise DomainError(f"channel {channel!r} is not valid for kind {kind!r}", 400)
    row, _ = NotificationTemplate.objects.update_or_create(
        kind=kind,
        channel=channel,
        locale="",
        defaults={"subject": subject, "body": body, "html_body": html_body},
    )
    return row


def delete_template(kind: str, channel: str) -> None:
    NotificationTemplate.objects.filter(kind=kind, channel=channel, locale="").delete()


def set_webhook(webhook_id, *, url: str, kinds: list[str], is_active: bool, secret: str | None = None):
    """Create/update a webhook. Validates the URL (SSRF) + that each kind exists; encrypts a secret."""
    validate_webhook_url(url)
    for kind in kinds:
        get_kind(kind)
    row = Webhook.objects.filter(id=webhook_id).first() if webhook_id else Webhook()
    if row is None:
        raise DomainError("webhook not found", 404)
    row.url = url
    row.kinds = list(kinds)
    row.is_active = is_active
    if secret is not None and secret != "":
        row.secret_enc = crypto.encrypt(secret)
    row.save()
    return row


def delete_webhook(webhook_id) -> None:
    Webhook.objects.filter(id=webhook_id).delete()


_FREQUENCIES = {"daily", "weekly", "monthly"}


def set_schedule(
    schedule_id,
    *,
    kind: str,
    recipients: dict,
    context: dict,
    frequency: str,
    hour: int,
    weekday: int | None,
    day: int | None,
    is_active: bool,
):
    """Create/update a recurring schedule; validates kind/frequency/ranges and (re)computes
    next_run_at in the tenant's timezone."""
    from easybiz.core.notifications.scheduling import compute_next_run

    get_kind(kind)  # KindError (400) for an unknown kind
    if frequency not in _FREQUENCIES:
        raise DomainError(f"unknown frequency {frequency!r}", 400)
    if not 0 <= hour <= 23:
        raise DomainError("hour must be 0..23", 400)
    if frequency == "weekly" and not (weekday is not None and 0 <= weekday <= 6):
        raise DomainError("weekly schedule needs weekday 0..6", 400)
    if frequency == "monthly" and not (day is not None and 1 <= day <= 28):
        raise DomainError("monthly schedule needs day 1..28", 400)
    rtype = (recipients or {}).get("type")
    if rtype not in {"all", "role"}:
        raise DomainError("recipients.type must be 'all' or 'role'", 400)
    if rtype == "role" and not (recipients or {}).get("role"):
        raise DomainError("a role recipient needs a role name", 400)
    row = Schedule.objects.filter(id=schedule_id).first() if schedule_id else Schedule()
    if row is None:
        raise DomainError("schedule not found", 404)
    row.kind = kind
    row.recipients = recipients
    row.context = context or {}
    row.frequency = frequency
    row.hour = hour
    row.weekday = weekday
    row.day = day
    row.is_active = is_active
    row.next_run_at = compute_next_run(
        frequency=frequency, hour=hour, weekday=weekday, day=day,
        tz=get_tenant_timezone(), after=timezone.now(),
    )
    row.save()
    return row


def delete_schedule(schedule_id) -> None:
    Schedule.objects.filter(id=schedule_id).delete()


def webhook_secret(webhook_id) -> str | None:
    row = Webhook.objects.filter(id=webhook_id).first()
    if row is None or not row.secret_enc:
        return None
    return crypto.decrypt(row.secret_enc)


def set_user_preferences(user_id, rows) -> None:
    """Replace a user's preferences with the given rows: (kind, channels[, cadence])."""
    with transaction.atomic():
        Preference.objects.filter(user_id=user_id).delete()
        Preference.objects.bulk_create(
            [
                Preference(
                    user_id=user_id,
                    kind=row[0],
                    channels=list(row[1]),
                    cadence=row[2] if len(row) > 2 else "immediate",
                )
                for row in rows
            ]
        )

from __future__ import annotations

import json
import logging
import time
from collections import Counter
from collections.abc import Iterable, Iterator
from datetime import datetime, timedelta
from uuid import UUID

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection
from django.db import transaction
from django.db.models import Q
from django.template import Context, Template
from django.utils import timezone

from easybiz.core.contracts import DeliveryResult
from easybiz.core.kernel import extensions
from easybiz.core.notifications import queries
from easybiz.core.notifications.enums import DeliveryStatus
from easybiz.core.notifications.kinds import get_kind
from easybiz.core.notifications.models import Delivery, Notification, Schedule
from easybiz.core.notifications.scheduling import compute_next_run
from easybiz.core.users.models import Membership, User

logger = logging.getLogger(__name__)


def _render(template: str, context: dict, *, autoescape: bool = False) -> str:
    return Template(template).render(Context(context, autoescape=autoescape))


def render_for(kind_key: str, channel: str, context: dict) -> tuple[str, str, str]:
    """(subject, body, html) for a kind on a channel — a per-tenant template override if one
    exists, else the kind's code-default templates. HTML is override-only (else "")."""
    spec = get_kind(kind_key)
    override = queries.get_template(kind_key, channel)
    if override is not None:
        html = _render(override.html_body, context, autoescape=True) if override.html_body else ""
        return _render(override.subject, context), _render(override.body, context), html
    subject = _render(spec.title_template, context)
    body = _render(spec.body_template, context) if spec.body_template else ""
    return subject, body, ""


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
    _enqueue_webhooks(kind, context)  # fires on the kind regardless of user recipients
    if not recipients:
        return []
    rendered = {ch: render_for(kind, ch, context) for ch in spec.allowed_channels}
    status = DeliveryStatus.SCHEDULED if schedule_at else DeliveryStatus.PENDING
    available = queries.enabled_channel_keys() | {"in_app"}
    now = timezone.now()
    created: list[Notification] = []
    for user_id in recipients:
        effective = queries.effective_channels(user_id, kind, available)
        cadence = queries.effective_cadence(user_id, kind) if spec.digestable else "immediate"
        digesting = spec.digestable and cadence != "immediate" and schedule_at is None
        window_key, window_close = _digest_window(cadence, now) if digesting else ("", None)
        notification = None
        if "in_app" in effective:
            title, body, _ = rendered["in_app"]
            notification = Notification.objects.create(
                user_id=user_id, kind=kind, title=title, body=body, link=link, data=context
            )
            created.append(notification)
        for channel in sorted(effective - {"in_app"}):
            target = _target_for(channel, user_id)
            if not target:
                continue
            subject, body, html = rendered[channel]
            Delivery.objects.create(
                notification_id=notification.id if notification else None,
                channel=channel,
                target=target,
                status=status,
                scheduled_for=window_close if digesting else schedule_at,
                digest_key=f"{user_id}:{kind}:{channel}:{window_key}" if digesting else None,
                payload={"subject": subject, "body": body, "html": html, "data": context},
            )
    return created


def _enqueue_webhooks(kind: str, context: dict) -> None:
    hooks = queries.active_webhooks_for_kind(kind)
    if not hooks:
        return
    subject, body, _ = render_for(kind, "webhook", context)
    for webhook in hooks:
        Delivery.objects.create(
            channel="webhook",
            target=webhook.url,
            status=DeliveryStatus.PENDING,
            payload={
                "subject": subject,
                "body": body,
                "data": {"kind": kind, "context": context, "webhook_id": str(webhook.id)},
            },
        )


def _digest_window(cadence: str, now: datetime) -> tuple[str, datetime]:
    if cadence == "hourly":
        start = now.replace(minute=0, second=0, microsecond=0)
        return start.isoformat(), start + timedelta(hours=1)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return start.isoformat(), start + timedelta(days=1)


def send_system(address: str, kind: str, context: dict | None = None) -> DeliveryResult:
    """Send an email via the PLATFORM email config (ours) — for bootstrap/operator sends where
    there is no tenant config (public schema / brand-new tenant). No delivery row is recorded.
    Renders the kind's code defaults — per-tenant template overrides don't apply to platform sends
    and `notif_template` doesn't exist in the public schema."""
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
        timeout=settings.EASYBIZ_EMAIL_TIMEOUT,
    )
    try:
        EmailMultiAlternatives(subject, body, cfg["from_addr"], [address], connection=connection).send()
        return DeliveryResult(ok=True)
    except Exception as exc:  # noqa: BLE001
        return DeliveryResult(ok=False, error=str(exc))


def send_tenant(address: str, kind: str, context: dict | None = None) -> DeliveryResult:
    """Send an email via the tenant's own email channel (for in-tenant invites/resets). Synchronous;
    no delivery row. Returns the channel's result (ok=False when the tenant hasn't configured email)."""
    context = context or {}
    subject, body, html = render_for(kind, "email", context)
    channel = next(
        (c for c in extensions.contributors("core.notification_channels") if c.key == "email"), None
    )
    if channel is None:
        return DeliveryResult(ok=False, error="no email channel")
    return channel.deliver(target=address, subject=subject, body=body, data=context, html=html)


def process_due_deliveries(limit: int = 100, now: datetime | None = None) -> Counter:
    """Deliver due notif_delivery rows in the current schema. Each delivery is processed in its own
    transaction (lock + send + status write), so one failure never rolls back another's `sent`
    status (no double-send) and a slow send never holds locks across the whole batch."""
    now = now or timezone.now()
    counts: Counter = Counter()
    channels = {c.key: c for c in extensions.contributors("core.notification_channels")}
    max_attempts = settings.EASYBIZ_NOTIF_MAX_ATTEMPTS
    due_ids = list(
        Delivery.objects.filter(
            status__in=[DeliveryStatus.PENDING, DeliveryStatus.SCHEDULED],
            next_attempt_at__lte=now,
            digest_key__isnull=True,
        )
        .filter(Q(scheduled_for__isnull=True) | Q(scheduled_for__lte=now))
        .order_by("created_at")
        .values_list("id", flat=True)[:limit]
    )
    for delivery_id in due_ids:
        try:
            with transaction.atomic():
                delivery = (
                    Delivery.objects.select_for_update(skip_locked=True)
                    .filter(
                        id=delivery_id,
                        status__in=[DeliveryStatus.PENDING, DeliveryStatus.SCHEDULED],
                    )
                    .first()
                )
                if delivery is None:
                    continue
                _process_one(delivery, channels, now, max_attempts, counts)
        except Exception:  # noqa: BLE001
            logger.exception("notification delivery %s errored", delivery_id)
    due_keys = list(
        Delivery.objects.filter(
            status=DeliveryStatus.PENDING,
            digest_key__isnull=False,
            next_attempt_at__lte=now,
            scheduled_for__lte=now,
        )
        .values_list("digest_key", flat=True)
        .distinct()[:limit]
    )
    for digest_key in due_keys:
        try:
            with transaction.atomic():
                _process_digest_group(digest_key, channels, now, max_attempts, counts)
        except Exception:  # noqa: BLE001
            logger.exception("notification digest group %s errored", digest_key)
    return counts


def build_event_stream(
    user_id,
    *,
    max_seconds: int,
    tick_seconds: float,
    sleeper=time.sleep,
    clock=time.monotonic,
) -> Iterator[str]:
    """SSE event stream for a user's in-app notifications: emits a data event when the caller's
    (unread_count, latest id) changes, else a keep-alive comment, until max_seconds elapses."""

    def _signature():
        count = Notification.objects.filter(user_id=user_id, read_at__isnull=True).count()
        latest = (
            Notification.objects.filter(user_id=user_id)
            .order_by("-created_at")
            .values_list("id", flat=True)
            .first()
        )
        return count, str(latest or "")

    count, latest = _signature()
    yield f"data: {json.dumps({'unread_count': count})}\n\n"
    last = (count, latest)
    deadline = clock() + max_seconds
    while clock() < deadline:
        sleeper(tick_seconds)
        signature = _signature()
        if signature != last:
            yield f"data: {json.dumps({'unread_count': signature[0]})}\n\n"
            last = signature
        else:
            yield ": ping\n\n"


def _resolve_recipients(recipients: dict, tenant) -> list[UUID]:
    """User ids for a schedule's recipient spec, scoped to the tenant's active membership."""
    if tenant is None:
        return []
    member_ids = set(
        Membership.objects.filter(tenant=tenant, is_active=True).values_list("user_id", flat=True)
    )
    rtype = (recipients or {}).get("type")
    if rtype == "all":
        return list(member_ids)
    if rtype == "role":
        from easybiz.core.iam.models import UserRole

        holders = set(
            UserRole.objects.filter(role__name=(recipients or {}).get("role")).values_list(
                "user_id", flat=True
            )
        )
        return list(holders & member_ids)
    return []


def process_due_schedules(now: datetime | None = None) -> Counter:
    """Fire due recurring schedules in the current tenant schema. Each schedule is advanced in its
    own transaction (lock + notify + advance next_run_at), so a re-run never double-fires."""
    from django.db import connection

    from easybiz.core.tenancy.models import Tenant

    now = now or timezone.now()
    counts: Counter = Counter()
    tenant = Tenant.objects.filter(schema_name=connection.schema_name).first()
    if tenant is None:
        logger.warning("no Tenant row for schema %s; schedules fire to nobody", connection.schema_name)
    tz = tenant.timezone if tenant else "UTC"
    due_ids = list(
        Schedule.objects.filter(is_active=True, next_run_at__lte=now).values_list("id", flat=True)
    )
    for schedule_id in due_ids:
        try:
            with transaction.atomic():
                schedule = (
                    Schedule.objects.select_for_update(skip_locked=True)
                    .filter(id=schedule_id, is_active=True, next_run_at__lte=now)
                    .first()
                )
                if schedule is None:
                    continue
                user_ids = _resolve_recipients(schedule.recipients, tenant)
                if user_ids:
                    notify(user_ids, schedule.kind, schedule.context or {})
                schedule.last_run_at = now
                schedule.next_run_at = compute_next_run(
                    frequency=schedule.frequency,
                    hour=schedule.hour,
                    weekday=schedule.weekday,
                    day=schedule.day,
                    tz=tz,
                    after=now,
                )
                schedule.save(update_fields=["last_run_at", "next_run_at"])
                counts["fired"] += 1
        except Exception:  # noqa: BLE001
            logger.exception("notification schedule %s errored", schedule_id)
    return counts


def _process_digest_group(digest_key, channels, now, max_attempts, counts) -> None:
    # Blocking lock (not skip_locked): the whole group must be claimed atomically. A concurrent
    # worker on the same digest_key blocks, then re-reads these rows as sent (empty group) — so it
    # never sends a partial digest.
    rows = list(
        Delivery.objects.select_for_update()
        .filter(digest_key=digest_key, status=DeliveryStatus.PENDING, scheduled_for__lte=now)
        .order_by("created_at")
    )
    if not rows:
        return
    channel = channels.get(rows[0].channel)
    if channel is None:
        for row in rows:
            row.status = DeliveryStatus.DEAD
            row.last_error = f"no provider for channel {rows[0].channel!r}"
            row.save(update_fields=["status", "last_error"])
        counts["dead"] += len(rows)
        return
    subject = f"{len(rows)} new notifications"
    body = "\n".join(f"- {r.payload.get('subject', '')}" for r in rows)
    try:
        result = channel.deliver(target=rows[0].target, subject=subject, body=body, data={})
    except Exception as exc:  # noqa: BLE001
        result = DeliveryResult(ok=False, error=str(exc))
    if result.ok:
        for row in rows:
            row.status = DeliveryStatus.SENT
            row.sent_at = now
            row.save(update_fields=["status", "sent_at"])
        counts["sent"] += 1
        return
    for row in rows:
        row.attempts += 1
        row.last_error = result.error or "digest delivery failed"
        if row.attempts >= max_attempts:
            row.status = DeliveryStatus.DEAD
        else:
            row.next_attempt_at = now + timedelta(seconds=min(3600, 2**row.attempts * 60))
        row.save(update_fields=["attempts", "last_error", "status", "next_attempt_at"])
    counts["retry"] += 1


def _process_one(delivery, channels, now, max_attempts, counts) -> None:
    channel = channels.get(delivery.channel)
    if channel is None:
        delivery.status = DeliveryStatus.DEAD
        delivery.last_error = f"no provider for channel {delivery.channel!r}"
        delivery.save(update_fields=["status", "last_error"])
        counts["dead"] += 1
        return
    payload = delivery.payload or {}
    try:
        result = channel.deliver(
            target=delivery.target,
            subject=payload.get("subject", ""),
            body=payload.get("body", ""),
            data=payload.get("data", {}),
            html=payload.get("html", ""),
        )
    except Exception as exc:  # noqa: BLE001
        result = DeliveryResult(ok=False, error=str(exc))
    if result.ok:
        delivery.status = DeliveryStatus.SENT
        delivery.sent_at = now
        delivery.save(update_fields=["status", "sent_at"])
        counts["sent"] += 1
        return
    delivery.attempts += 1
    delivery.last_error = result.error or "delivery failed"
    if delivery.attempts >= max_attempts:
        delivery.status = DeliveryStatus.DEAD
        counts["dead"] += 1
    else:
        delivery.status = DeliveryStatus.PENDING
        delivery.next_attempt_at = now + timedelta(seconds=min(3600, 2**delivery.attempts * 60))
        counts["retry"] += 1
    delivery.save(update_fields=["attempts", "last_error", "status", "next_attempt_at"])

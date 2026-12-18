from __future__ import annotations

from uuid import UUID

from easybiz.core.api.paging import paginate
from easybiz.core.notifications.kinds import all_kinds, get_kind
from easybiz.core.notifications.models import (
    ChannelConfig,
    Notification,
    NotificationTemplate,
    Preference,
    Schedule,
    Webhook,
)


def list_for_user(user_id: UUID, *, limit: int = 50, cursor: str | None = None) -> dict:
    """Keyset page of a user's notifications, newest first."""
    qs = Notification.objects.filter(user_id=user_id)
    return paginate(qs, limit=limit, cursor=cursor, order_by="-created_at")


def list_channel_configs() -> list[dict]:
    """All channel configs for the tenant — secrets are never included (configured flag only)."""
    return [
        {
            "channel": c.channel,
            "is_enabled": c.is_enabled,
            "config": c.config,
            "secret_configured": bool(c.secret_enc),
        }
        for c in ChannelConfig.objects.order_by("channel")
    ]


def enabled_channel_keys() -> set[str]:
    """Channel keys the tenant has turned on."""
    return set(ChannelConfig.objects.filter(is_enabled=True).values_list("channel", flat=True))


def get_user_preferences(user_id) -> dict[str, list[str]]:
    """A user's stored channel preferences, keyed by kind ('*' = user default)."""
    return {p.kind: p.channels for p in Preference.objects.filter(user_id=user_id)}


def effective_cadence(user_id, kind_key: str) -> str:
    """The digest cadence for `(user, kind)`: per-kind pref ?? user default ?? 'immediate'."""
    rows = {p.kind: p.cadence for p in Preference.objects.filter(user_id=user_id)}
    return rows.get(kind_key) or rows.get("*") or "immediate"


def get_template(kind: str, channel: str, locale: str = "") -> NotificationTemplate | None:
    """A template override for (kind, channel), preferring the given locale then the default."""
    rows = {t.locale: t for t in NotificationTemplate.objects.filter(kind=kind, channel=channel)}
    return rows.get(locale) or rows.get("")


def list_webhooks() -> list[dict]:
    return [
        {
            "id": str(w.id),
            "url": w.url,
            "kinds": w.kinds,
            "is_active": w.is_active,
            "secret_configured": bool(w.secret_enc),
        }
        for w in Webhook.objects.order_by("created_at")
    ]


def active_webhooks_for_kind(kind: str) -> list[Webhook]:
    return [w for w in Webhook.objects.filter(is_active=True) if kind in w.kinds]


def list_schedules() -> list[dict]:
    return [
        {
            "id": str(s.id),
            "kind": s.kind,
            "recipients": s.recipients or {"type": "all"},
            "context": s.context or {},
            "frequency": s.frequency,
            "hour": s.hour,
            "weekday": s.weekday,
            "day": s.day,
            "is_active": s.is_active,
            "next_run_at": s.next_run_at.isoformat() if s.next_run_at else None,
            "last_run_at": s.last_run_at.isoformat() if s.last_run_at else None,
        }
        for s in Schedule.objects.order_by("created_at")
    ]


def template_catalog() -> list[dict]:
    """Every (kind, channel) template — the override if set, else the kind's code default."""
    out = []
    for k in all_kinds():
        for channel in sorted(k.allowed_channels):
            override = get_template(k.key, channel)
            out.append(
                {
                    "kind": k.key,
                    "channel": channel,
                    "subject": override.subject if override else k.title_template,
                    "body": override.body if override else k.body_template,
                    "html_body": override.html_body if override else "",
                    "overridden": override is not None,
                }
            )
    return out


def get_user_preference_rows(user_id) -> list[dict]:
    """A user's preference rows (kind, channels, cadence) for the preferences API."""
    return [
        {"kind": p.kind, "channels": p.channels, "cadence": p.cadence}
        for p in Preference.objects.filter(user_id=user_id).order_by("kind")
    ]


def effective_channels(user_id, kind_key: str, available: set[str] | None = None) -> set[str]:
    """The channels a notification of `kind_key` should reach `user_id` on. `available` may be passed
    to avoid re-querying the tenant's enabled channels across a multi-recipient fan-out."""
    spec = get_kind(kind_key)
    if available is None:
        available = enabled_channel_keys() | {"in_app"}
    prefs = get_user_preferences(user_id)
    if kind_key in prefs:
        base = set(prefs[kind_key])
    elif prefs.get("*"):
        # A non-empty user default; an empty "*" list is "no channel override" (cadence-only), so
        # it falls through to the kind default rather than suppressing every kind.
        base = set(prefs["*"])
    else:
        base = set(spec.default_channels)
    base |= spec.mandatory_channels
    return base & spec.allowed_channels & available


def kinds_catalog() -> dict:
    """The notification kinds + the tenant's available channels, for the preferences UI."""
    kinds = [
        {
            "key": k.key,
            "label": k.label or k.key,
            "allowed_channels": sorted(k.allowed_channels),
            "default_channels": sorted(k.default_channels),
            "mandatory_channels": sorted(k.mandatory_channels),
            "digestable": k.digestable,
        }
        for k in all_kinds()
    ]
    return {"kinds": kinds, "available_channels": sorted(enabled_channel_keys() | {"in_app"})}

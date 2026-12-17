from __future__ import annotations

from uuid import UUID

from easybiz.core.api.paging import paginate
from easybiz.core.notifications.models import ChannelConfig, Notification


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

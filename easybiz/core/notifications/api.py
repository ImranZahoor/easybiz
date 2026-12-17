from __future__ import annotations

from uuid import UUID

from ninja import Router

from easybiz.core.api.security import authenticated, perm
from easybiz.core.notifications import commands, queries
from easybiz.core.notifications.schemas import (
    ChannelConfigIn,
    ChannelConfigOut,
    NotificationOut,
    NotificationPage,
    ReadAllOut,
    UnreadCountOut,
)

router = Router()


@router.get("", auth=authenticated, response=NotificationPage)
def list_notifications(request, limit: int = 50, cursor: str | None = None):
    """The caller's own notifications, newest first (keyset-paginated)."""
    return queries.list_for_user(request.auth.id, limit=limit, cursor=cursor)


@router.get("/unread-count", auth=authenticated, response=UnreadCountOut)
def unread_count(request):
    return {"count": commands.unread_count(request.auth.id)}


@router.post("/read-all", auth=authenticated, response=ReadAllOut)
def read_all(request):
    return {"updated": commands.mark_all_read(request.auth.id)}


@router.post("/{notif_id}/read", auth=authenticated, response=NotificationOut)
def mark_read(request, notif_id: UUID):
    return commands.mark_read(request.auth.id, notif_id)


@router.get("/channels", auth=perm("core.notification.manage"), response=list[ChannelConfigOut])
def list_channels(request):
    return queries.list_channel_configs()


@router.put("/channels/{channel}", auth=perm("core.notification.manage"), response=ChannelConfigOut)
def set_channel(request, channel: str, data: ChannelConfigIn):
    commands.set_channel_config(
        channel, is_enabled=data.is_enabled, config=data.config, secret=data.secret
    )
    return next(c for c in queries.list_channel_configs() if c["channel"] == channel)

from __future__ import annotations

from uuid import UUID

from ninja import Router

from easybiz.core.api.security import authenticated
from easybiz.core.notifications import commands, queries
from easybiz.core.notifications.schemas import (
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

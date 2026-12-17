from __future__ import annotations

from uuid import UUID

from easybiz.core.api.paging import paginate
from easybiz.core.notifications.models import Notification


def list_for_user(user_id: UUID, *, limit: int = 50, cursor: str | None = None) -> dict:
    """Keyset page of a user's notifications, newest first."""
    qs = Notification.objects.filter(user_id=user_id)
    return paginate(qs, limit=limit, cursor=cursor, order_by="-created_at")

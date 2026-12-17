from __future__ import annotations

from uuid import UUID

from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.notifications.models import Notification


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

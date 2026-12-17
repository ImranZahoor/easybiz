from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from django.template import Context, Template

from easybiz.core.kernel import extensions
from easybiz.core.notifications.kinds import get_kind
from easybiz.core.notifications.models import Notification


def _render(template: str, context: dict) -> str:
    # autoescape off: the rendered text is stored as plain data and escaped once by the UI.
    return Template(template).render(Context(context, autoescape=False))


def notify(
    user_ids: Iterable[UUID], kind: str, context: dict | None = None, *, link: str = ""
) -> list[Notification]:
    """Create in-app notifications for each recipient (Slice 1: in-app channel only)."""
    spec = get_kind(kind)
    context = context or {}
    recipients = list(user_ids)
    if not recipients:
        return []
    available = {c.key for c in extensions.contributors("core.notification_channels")}
    if "in_app" not in (spec.default_channels & available):
        return []
    title = _render(spec.title_template, context)
    body = _render(spec.body_template, context) if spec.body_template else ""
    rows = [
        Notification(user_id=uid, kind=kind, title=title, body=body, link=link, data=context)
        for uid in recipients
    ]
    return Notification.objects.bulk_create(rows)

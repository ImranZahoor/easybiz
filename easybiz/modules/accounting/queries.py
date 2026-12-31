from __future__ import annotations

from easybiz.modules.accounting.enums import ExceptionStatus
from easybiz.modules.accounting.models import ExceptionQueue, JournalEntry


def list_exceptions(status: str = ExceptionStatus.OPEN.value) -> list[ExceptionQueue]:
    return list(ExceptionQueue.objects.filter(status=status).order_by("created_at"))


def get_entry(entry_id) -> JournalEntry | None:
    return JournalEntry.objects.filter(id=entry_id).prefetch_related("lines").first()

from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from ninja import Schema

from easybiz.core.api.refs import ref
from easybiz.core.api.types import Ref
from easybiz.modules.timesheets.enums import EntryStatus

# --- Projects ----------------------------------------------------------------


class ProjectFields(Schema):
    code: str
    name: str


class ProjectIn(ProjectFields):
    """Create-project request body."""


class CreateProjectParams(ProjectFields):
    """Command input: request fields plus the server-derived actor."""

    actor_id: UUID


class ProjectOut(Schema):
    id: str
    code: str
    name: str
    is_active: bool

    @classmethod
    def of(cls, project) -> ProjectOut:
        return cls(
            id=str(project.id), code=project.code, name=project.name, is_active=project.is_active
        )


# --- Entries -----------------------------------------------------------------


class EntryFields(Schema):
    project_id: UUID
    work_date: date
    hours: Decimal
    note: str = ""


class EntryIn(EntryFields):
    """Create-entry request body."""


class CreateEntryParams(EntryFields):
    """Command input: request fields plus the server-derived author."""

    user_id: UUID


class SubmitEntryParams(Schema):
    user_id: UUID
    entry_id: UUID


class ReviewEntryParams(Schema):
    reviewer_id: UUID
    entry_id: UUID
    review_note: str = ""


class RejectIn(Schema):
    reason: str = ""


class OverviewIn(Schema):
    """Composite-overview request: a date window plus how many recent entries to echo."""

    start: date
    end: date
    recent: int = 5


class EntryOut(Schema):
    id: str
    user_id: str
    project_id: str
    user: Ref
    project: Ref
    work_date: str
    hours: str
    note: str
    status: EntryStatus

    @classmethod
    def of(cls, entry, user_labels: dict[str, str]) -> EntryOut:
        uid = str(entry.user_id)
        return cls(
            id=str(entry.id),
            user_id=uid,
            project_id=str(entry.project_id),
            user=Ref(id=uid, label=user_labels.get(uid) or uid),
            project=ref(entry.project),
            work_date=entry.work_date.isoformat(),
            hours=str(entry.hours),
            note=entry.note,
            status=entry.status,
        )

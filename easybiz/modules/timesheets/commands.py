from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from easybiz.core.api.refs import label_users
from easybiz.core.audit import service as audit
from easybiz.core.contracts import EmployeeProvider
from easybiz.core.errors import DomainError
from easybiz.core.events import service as events
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.core.settings import service as settings
from easybiz.modules.timesheets import queries
from easybiz.modules.timesheets.enums import EntryStatus
from easybiz.modules.timesheets.models import Entry, Project
from easybiz.modules.timesheets.types import (
    CreateEntryParams,
    CreateProjectParams,
    DeleteEntryParams,
    EntryOut,
    ProjectOut,
    ReviewEntryParams,
    SubmitEntryParams,
    UpdateEntryParams,
)


def _entry_out(entry) -> EntryOut:
    """Serialize an entry with labels for both its author and (if reviewed) its reviewer."""
    ids = [uid for uid in (entry.user_id, entry.reviewed_by) if uid]
    return EntryOut.of(entry, label_users(ids))


class TimesheetError(DomainError):
    """A Timesheets domain-rule violation (maps to its HTTP status via the API handler)."""


def create_project(params: CreateProjectParams) -> ProjectOut:
    """Create a project with an uppercase, unique code."""
    code = params.code.upper()
    if queries.project_exists(code):
        raise TimesheetError(f"project {code!r} already exists", 409)
    project = Project.objects.create(code=code, name=params.name)
    audit.record(
        params.actor_id, "timesheets.project.created", entity="project", entity_id=str(project.id)
    )
    return ProjectOut.of(project)


def _validate_hours(hours: Decimal) -> None:
    """Shared hours rule for create + edit: within (0, tenant max] and at most 2 decimals."""
    max_hours = settings.get_value("timesheets", "max_hours_per_entry")
    if not (Decimal(0) < hours <= Decimal(str(max_hours))) or hours != hours.quantize(Decimal("0.01")):
        raise TimesheetError(f"hours must be in (0, {max_hours}] with at most 2 decimal places", 422)


def _require_active_employee(user_id: UUID) -> None:
    """If HR is enabled, the author must be an active employee; a no-op otherwise."""
    provider = capabilities.get(EmployeeProvider, optional=True)
    if provider is None:
        return
    employee = provider.find_by_user(user_id)
    if employee is None or employee.status != "active":
        raise TimesheetError("not an active employee", 422)


def create_entry(params: CreateEntryParams) -> EntryOut:
    """Create a draft entry for the author against an active project."""
    _require_active_employee(params.user_id)
    _validate_hours(params.hours)
    project = queries.active_project(params.project_id)
    if project is None:
        raise TimesheetError("project not found or inactive", 404)
    entry = Entry.objects.create(
        user_id=params.user_id,
        project=project,
        work_date=params.work_date,
        hours=params.hours,
        note=params.note,
    )
    return _entry_out(entry)


def update_entry(params: UpdateEntryParams) -> EntryOut:
    """Edit the author's own draft or rejected entry; status is left unchanged."""
    entry = queries.own_entry(params.user_id, params.entry_id)
    if entry is None:
        raise TimesheetError("entry not found", 404)
    if entry.status not in (EntryStatus.DRAFT, EntryStatus.REJECTED):
        raise TimesheetError(f"cannot edit a {entry.status} entry", 409)
    _validate_hours(params.hours)
    entry.hours = params.hours
    fields = ["hours"]
    if params.note is not None:  # omitted note → leave the existing one untouched
        entry.note = params.note
        fields.append("note")
    entry.save(update_fields=fields)
    return _entry_out(entry)


def delete_entry(params: DeleteEntryParams) -> None:
    """Delete the author's own draft entry (how a grid cell is cleared)."""
    entry = queries.own_entry(params.user_id, params.entry_id)
    if entry is None:
        raise TimesheetError("entry not found", 404)
    if entry.status != EntryStatus.DRAFT:
        raise TimesheetError(f"cannot delete a {entry.status} entry", 409)
    entry.delete()


def submit_entry(params: SubmitEntryParams) -> EntryOut:
    """Submit the author's own draft or rejected entry."""
    entry = queries.own_entry(params.user_id, params.entry_id)
    if entry is None:
        raise TimesheetError("entry not found", 404)
    if entry.status not in (EntryStatus.DRAFT, EntryStatus.REJECTED):
        raise TimesheetError(f"cannot submit a {entry.status} entry", 409)
    entry.status = EntryStatus.SUBMITTED
    entry.submitted_at = timezone.now()
    entry.save(update_fields=["status", "submitted_at"])
    return _entry_out(entry)


def approve_entry(params: ReviewEntryParams) -> EntryOut:
    """Approve a submitted entry (not the reviewer's own); publishes timesheets.entry.approved."""
    return _review(params, EntryStatus.APPROVED, "timesheets.entry.approved")


def reject_entry(params: ReviewEntryParams) -> EntryOut:
    """Reject a submitted entry (not the reviewer's own); publishes timesheets.entry.rejected."""
    return _review(params, EntryStatus.REJECTED, "timesheets.entry.rejected")


def drop_user_drafts(user_id: UUID) -> None:
    """Delete a user's draft entries; submitted/approved/rejected time is kept."""
    Entry.objects.filter(user_id=user_id, status=EntryStatus.DRAFT).delete()


def drop_user_drafts_after(user_id: UUID, effective_date: date) -> None:
    """Delete a terminated user's draft entries dated after effective_date; earlier drafts and
    submitted/approved/rejected time are kept."""
    Entry.objects.filter(
        user_id=user_id, status=EntryStatus.DRAFT, work_date__gt=effective_date
    ).delete()


def _review(params: ReviewEntryParams, new_status: str, event_name: str) -> EntryOut:
    entry = queries.entry(params.entry_id)
    if entry is None:
        raise TimesheetError("entry not found", 404)
    if entry.status != EntryStatus.SUBMITTED:
        raise TimesheetError(f"entry is {entry.status}, not submitted", 409)
    if entry.user_id == params.reviewer_id:
        raise TimesheetError("cannot review your own time", 403)
    if new_status == EntryStatus.APPROVED and not iam.authorize(
        params.reviewer_id, "timesheets.entry.approve", resource={"hours": float(entry.hours)}
    ):
        raise TimesheetError("approval exceeds your approval limit", 403)
    if (
        new_status == EntryStatus.REJECTED
        and settings.get_value("timesheets", "require_reject_reason")
        and not (params.review_note or "").strip()
    ):
        raise TimesheetError("a reason is required to reject an entry", 422)
    with transaction.atomic():
        entry.status = new_status
        entry.reviewed_by = params.reviewer_id
        entry.review_note = params.review_note
        entry.reviewed_at = timezone.now()
        entry.save(update_fields=["status", "reviewed_by", "review_note", "reviewed_at"])
        audit.record(
            params.reviewer_id,
            f"timesheets.entry.{new_status}",
            entity="entry",
            entity_id=str(entry.id),
        )
        events.publish(
            event_name,
            {
                "entry_id": str(entry.id),
                "user_id": str(entry.user_id),
                "project_id": str(entry.project_id),
                "work_date": entry.work_date.isoformat(),
                "hours": str(entry.hours),
            },
            producer="timesheets",
        )
    return _entry_out(entry)

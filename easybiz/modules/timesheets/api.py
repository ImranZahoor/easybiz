from datetime import date, timedelta
from uuid import UUID

from django.utils import timezone
from ninja import Query, Router
from ninja.responses import Status

from easybiz.core.api.security import authenticated, perm
from easybiz.core.iam import service as iam
from easybiz.modules.timesheets import commands, queries
from easybiz.modules.timesheets.types import (
    CreateEntryParams,
    CreateProjectParams,
    DeleteEntryParams,
    EntryIn,
    EntryOut,
    EntryUpdateIn,
    ProjectIn,
    ProjectOut,
    RejectIn,
    ReviewEntryParams,
    SubmitEntryParams,
    TimesheetsSummaryOut,
    TimesheetsWeekOut,
    UpdateEntryParams,
)

router = Router()


def _can_approve(request) -> bool:
    return iam.has_permission(iam.permissions_for(request.auth.id), "timesheets.entry.approve")


@router.get("/projects", auth=perm("timesheets.project.read"), response=list[ProjectOut])
def list_projects(request):
    """Every project, ordered by code."""
    return queries.all_projects()


@router.post("/projects", auth=perm("timesheets.project.manage"), response={201: ProjectOut})
def create_project(request, data: ProjectIn):
    """Create a project; code is stored uppercase and must be unique (409)."""
    params = CreateProjectParams(actor_id=request.auth.id, **data.model_dump())
    return Status(201, commands.create_project(params))


@router.post("/entries", auth=perm("timesheets.entry.create"), response={201: EntryOut})
def create_entry(request, data: EntryIn):
    """Create a draft entry for the caller against an active project."""
    params = CreateEntryParams(user_id=request.auth.id, **data.model_dump())
    return Status(201, commands.create_entry(params))


@router.get("/entries", auth=perm("timesheets.entry.read"), response=list[EntryOut])
def list_entries(
    request,
    status: str | None = None,
    user_id: UUID | None = None,
    from_date: date | None = Query(None, alias="from"),
    to_date: date | None = Query(None, alias="to"),
):
    """Own entries for a plain reader; all entries (optionally filtered by user) for an approver.

    `from`/`to` restrict results to `work_date` in that inclusive range.
    """
    return queries.entries_for(
        request.auth.id, _can_approve(request), status, user_id, from_date, to_date
    )


@router.patch("/entries/{entry_id}", auth=perm("timesheets.entry.create"), response=EntryOut)
def update_entry(request, entry_id: UUID, data: EntryUpdateIn):
    """Edit the caller's own draft or rejected entry; status is left unchanged."""
    params = UpdateEntryParams(user_id=request.auth.id, entry_id=entry_id, **data.model_dump())
    return commands.update_entry(params)


@router.delete("/entries/{entry_id}", auth=perm("timesheets.entry.create"), response={204: None})
def delete_entry(request, entry_id: UUID):
    """Delete the caller's own draft entry."""
    commands.delete_entry(DeleteEntryParams(user_id=request.auth.id, entry_id=entry_id))
    return Status(204, None)


@router.post("/entries/{entry_id}/submit", auth=perm("timesheets.entry.create"), response=EntryOut)
def submit_entry(request, entry_id: UUID):
    """Submit the caller's own draft or rejected entry."""
    return commands.submit_entry(SubmitEntryParams(user_id=request.auth.id, entry_id=entry_id))


@router.post(
    "/entries/{entry_id}/approve", auth=perm("timesheets.entry.approve"), response=EntryOut
)
def approve_entry(request, entry_id: UUID):
    """Approve a submitted entry (not your own); publishes timesheets.entry.approved."""
    return commands.approve_entry(ReviewEntryParams(reviewer_id=request.auth.id, entry_id=entry_id))


@router.post("/entries/{entry_id}/reject", auth=perm("timesheets.entry.approve"), response=EntryOut)
def reject_entry(request, entry_id: UUID, data: RejectIn):
    """Reject a submitted entry (not your own); publishes timesheets.entry.rejected."""
    return commands.reject_entry(
        ReviewEntryParams(reviewer_id=request.auth.id, entry_id=entry_id, review_note=data.reason)
    )


@router.get("/summary", auth=authenticated, response=TimesheetsSummaryOut)
def summary(request):
    """Caller's current Mon-Sun week, rejected count, and (for approvers) review totals."""
    today = timezone.localdate()
    start = today - timedelta(days=today.weekday())
    end = start + timedelta(days=6)
    my_week = TimesheetsWeekOut.of(start, end, queries.week_summary(request.auth.id, start, end))
    return TimesheetsSummaryOut(
        my_week=my_week,
        my_rejected_count=queries.rejected_count(request.auth.id),
        review=queries.review_totals() if _can_approve(request) else None,
    )

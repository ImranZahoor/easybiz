from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from django.db.models import Count, Sum

from easybiz.core.api.refs import label_users
from easybiz.modules.timesheets.enums import EntryStatus
from easybiz.modules.timesheets.models import Entry, Project
from easybiz.modules.timesheets.types import (
    EntryOut,
    ProjectOut,
    TimesheetsReviewOut,
    TimesheetsWeekDayOut,
)

# --- public reads (return DTOs; nothing ORM-shaped reaches the handler) ------


def projects_queryset():
    return Project.objects.all()


def all_projects() -> list[ProjectOut]:
    return [ProjectOut.of(p) for p in projects_queryset().order_by("code")]


def entries_queryset(
    viewer_id: UUID,
    can_view_all: bool,
    status: str | None = None,
    user_id: UUID | None = None,
    start: date | None = None,
    end: date | None = None,
):
    """A reader sees only their own entries; an approver sees all, optionally filtered by user."""
    entries = Entry.objects.all()
    if can_view_all:
        if user_id:
            entries = entries.filter(user_id=user_id)
    else:
        entries = entries.filter(user_id=viewer_id)
    if status:
        entries = entries.filter(status=status)
    if start:
        entries = entries.filter(work_date__gte=start)
    if end:
        entries = entries.filter(work_date__lte=end)
    return entries


def entries_for(
    viewer_id: UUID,
    can_view_all: bool,
    status: str | None = None,
    user_id: UUID | None = None,
    start: date | None = None,
    end: date | None = None,
) -> list[EntryOut]:
    qs = entries_queryset(viewer_id, can_view_all, status, user_id, start, end)
    entries = list(qs.select_related("project").order_by("-work_date"))
    ids = {e.user_id for e in entries} | {e.reviewed_by for e in entries if e.reviewed_by}
    user_labels = label_users(ids)
    return [EntryOut.of(e, user_labels) for e in entries]


def approved_hours(user_id: UUID, start: date, end: date) -> Decimal:
    total = Entry.objects.filter(
        user_id=user_id, status=EntryStatus.APPROVED, work_date__gte=start, work_date__lte=end
    ).aggregate(total=Sum("hours"))["total"]
    return total or Decimal("0")


def week_summary(user_id: UUID, start: date, end: date) -> list[TimesheetsWeekDayOut]:
    """One row per calendar day start..end; hours sums all entries logged that day (drafts included)."""
    rows = (
        Entry.objects.filter(user_id=user_id, work_date__gte=start, work_date__lte=end)
        .values("work_date", "status")
        .annotate(hours=Sum("hours"), count=Count("id"))
    )
    empty = {"hours": Decimal("0"), "draft": 0, "submitted": 0, "approved": 0, "rejected": 0}
    by_day = {start + timedelta(days=i): dict(empty) for i in range((end - start).days + 1)}
    for row in rows:
        day = by_day[row["work_date"]]
        day[row["status"]] = row["count"]
        day["hours"] += row["hours"] or Decimal("0")
    return [TimesheetsWeekDayOut.of(day, **fields) for day, fields in by_day.items()]


def rejected_count(user_id: UUID) -> int:
    return Entry.objects.filter(user_id=user_id, status=EntryStatus.REJECTED).count()


def review_totals() -> TimesheetsReviewOut:
    """Totals over every submitted entry tenant-wide, for an approver's review queue."""
    agg = Entry.objects.filter(status=EntryStatus.SUBMITTED).aggregate(
        count=Count("id"), hours=Sum("hours"), people=Count("user_id", distinct=True)
    )
    return TimesheetsReviewOut(
        waiting_count=agg["count"] or 0,
        waiting_hours=float(agg["hours"] or 0),
        people=agg["people"] or 0,
    )


# --- internal lookups (return models for the command layer to mutate/FK) -----


def project_exists(code: str) -> bool:
    return Project.objects.filter(code=code).exists()


def active_project(project_id: UUID) -> Project | None:
    return Project.objects.filter(id=project_id, is_active=True).first()


def entry(entry_id: UUID) -> Entry | None:
    return Entry.objects.select_related("project").filter(id=entry_id).first()


def own_entry(user_id: UUID, entry_id: UUID) -> Entry | None:
    return Entry.objects.select_related("project").filter(id=entry_id, user_id=user_id).first()

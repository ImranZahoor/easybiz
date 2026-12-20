from django.utils import timezone

from easybiz.core.audit import service as audit
from easybiz.core.events import service as events
from easybiz.core.kernel.registry import subscribe
from easybiz.core.settings import service as settings
from easybiz.core.workflow import service as workflow
from easybiz.modules.timesheets import commands
from easybiz.modules.timesheets.commands import TimesheetError
from easybiz.modules.timesheets.enums import EntryStatus
from easybiz.modules.timesheets.models import Entry


@subscribe("core.membership.removed")
def drop_draft_entries(event):
    """Delete a removed member's draft time; submitted/approved/rejected is kept."""
    commands.drop_user_drafts(event["payload"]["user_id"])


@subscribe("hr.employee.terminated")
def drop_draft_entries_after_termination(event):
    """Delete a terminated employee's draft time dated after the effective date."""
    payload = event["payload"]
    commands.drop_user_drafts_after(payload["user_id"], payload["effective_date"])


def final_task(request, status):
    return request.tasks.filter(status=status).order_by("-acted_at").first()


def publish(entry, event_name):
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


def decide(request, status, event_name):
    entry = Entry.objects.get(id=request.entity_id)
    task = final_task(request, status)
    entry.status = status
    entry.reviewed_by = task.acted_by if task else None
    entry.review_note = task.comment if task else ""
    entry.reviewed_at = timezone.now()
    entry.save(update_fields=["status", "reviewed_by", "review_note", "reviewed_at"])
    audit.record(entry.reviewed_by, event_name, entity="entry", entity_id=str(entry.id))
    publish(entry, event_name)


class TimesheetsApprovalHandler:
    """Applies a workflow decision to the underlying timesheet entry."""

    def on_approved(self, request):
        decide(request, EntryStatus.APPROVED, "timesheets.entry.approved")

    def on_rejected(self, request):
        task = final_task(request, EntryStatus.REJECTED)
        note = (task.comment if task else "") or ""
        if settings.get_value("timesheets", "require_reject_reason") and not note.strip():
            raise TimesheetError("a reason is required to reject an entry", 422)
        decide(request, EntryStatus.REJECTED, "timesheets.entry.rejected")


workflow.register_handler(
    "timesheets.entry",
    TimesheetsApprovalHandler(),
    context_keys=["hours", "work_date", "project_code", "employee_name"],
)

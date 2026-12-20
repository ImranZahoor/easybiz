from easybiz.core.api.refs import label_users
from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow import service as workflow_service
from easybiz.core.workflow.enums import ApproverType
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.timesheets.enums import EntryStatus
from easybiz.modules.timesheets.models import Entry

_WORKFLOW = {
    "request_type": "timesheets.entry",
    "name": "Timesheet approval",
    "steps": [
        {
            "order": 1,
            "name": "Manager",
            "approver_type": ApproverType.EMPLOYEE_MANAGER.value,
            "fallback_role": "timesheet_approver",
        },
    ],
}


def seed_defaults():
    workflow_commands.register_default_definitions([_WORKFLOW])


def backfill_in_flight():
    """Open a workflow request for every already-submitted entry that lacks one, so items
    queued before the migration aren't stranded (no task to act on, can't re-submit). Idempotent:
    entries that already have a request are skipped. Call after `seed_defaults`."""
    done = set(
        ApprovalRequest.objects.filter(entity_type="timesheets.entry").values_list("entity_id", flat=True)
    )
    for entry in Entry.objects.filter(status=EntryStatus.SUBMITTED.value).select_related("project"):
        if entry.id in done:
            continue
        workflow_service.submit(
            "timesheets.entry",
            entity_type="timesheets.entry",
            entity_id=entry.id,
            submitted_by=entry.user_id,
            context={
                "hours": float(entry.hours),
                "work_date": entry.work_date.isoformat(),
                "project_code": entry.project.code,
                "employee_name": label_users([entry.user_id]).get(str(entry.user_id), ""),
            },
            notify=False,
        )

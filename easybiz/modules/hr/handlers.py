from django.utils import timezone

from easybiz.core.audit import service as audit
from easybiz.core.kernel.registry import subscribe
from easybiz.core.workflow import service as workflow
from easybiz.modules.hr import commands
from easybiz.modules.hr.enums import ChecklistTrigger, LeaveStatus
from easybiz.modules.hr.models import LeaveRequest


@subscribe("core.membership.removed")
def clear_employee_link(event):
    """Clear a removed member's linked employee id; the employee row is kept."""
    commands.clear_user_link(event["payload"]["user_id"])


@subscribe("hr.employee.hired")
def spawn_onboarding_checklists(event):
    """Spawn onboarding checklist runs for the newly hired employee."""
    commands.spawn_checklist_runs(event["payload"]["employee_id"], ChecklistTrigger.ONBOARDING)


@subscribe("hr.employee.terminated")
def spawn_offboarding_checklists(event):
    """Spawn offboarding checklist runs for the terminated employee."""
    commands.spawn_checklist_runs(event["payload"]["employee_id"], ChecklistTrigger.OFFBOARDING)


def final_task(request, status):
    return request.tasks.filter(status=status).order_by("-acted_at").first()


class LeaveApprovalHandler:
    """Applies a workflow decision to the underlying leave request."""

    def on_approved(self, request):
        leave_request = LeaveRequest.objects.get(id=request.entity_id)
        task = final_task(request, LeaveStatus.APPROVED.value)
        commands._apply_approval(leave_request, actor_id=task.acted_by if task else None)

    def on_rejected(self, request):
        leave_request = LeaveRequest.objects.get(id=request.entity_id)
        task = final_task(request, LeaveStatus.REJECTED.value)
        actor_id = task.acted_by if task else None
        note = (task.comment if task else "") or ""
        leave_request.status = LeaveStatus.REJECTED.value
        leave_request.decided_by = actor_id
        leave_request.decided_at = timezone.now()
        leave_request.save(update_fields=["status", "decided_by", "decided_at"])
        audit.record(
            actor_id,
            "hr.leave.rejected",
            entity="leaverequest",
            entity_id=str(leave_request.id),
            after={"note": note} if note else None,
        )


workflow.register_handler(
    "hr.leave",
    LeaveApprovalHandler(),
    context_keys=["working_days", "start_date", "end_date", "leave_type_code", "employee_name"],
)

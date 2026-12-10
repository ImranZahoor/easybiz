from easybiz.core.kernel.registry import subscribe
from easybiz.modules.hr import commands
from easybiz.modules.hr.enums import ChecklistTrigger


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

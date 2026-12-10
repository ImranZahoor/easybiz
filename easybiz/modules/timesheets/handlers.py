from easybiz.core.kernel.registry import subscribe
from easybiz.modules.timesheets import commands


@subscribe("core.membership.removed")
def drop_draft_entries(event):
    """Delete a removed member's draft time; submitted/approved/rejected is kept."""
    commands.drop_user_drafts(event["payload"]["user_id"])


@subscribe("hr.employee.terminated")
def drop_draft_entries_after_termination(event):
    """Delete a terminated employee's draft time dated after the effective date."""
    payload = event["payload"]
    commands.drop_user_drafts_after(payload["user_id"], payload["effective_date"])

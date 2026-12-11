from easybiz.core.kernel.registry import subscribe
from easybiz.modules.hr import commands


@subscribe("core.membership.removed")
def clear_employee_link(event):
    """Clear a removed member's linked employee id; the employee row is kept."""
    commands.clear_user_link(event["payload"]["user_id"])

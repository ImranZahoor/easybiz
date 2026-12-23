from easybiz.core.kernel.registry import subscribe


@subscribe("hr.employee.terminated")
def deactivate_badges_on_termination(event):
    """Stop ingesting for a terminated employee. Badge deactivation lands in plan task 11."""


@subscribe("core.membership.removed")
def on_membership_removed(event):
    """Clean up on membership removal. Implemented in plan task 11."""

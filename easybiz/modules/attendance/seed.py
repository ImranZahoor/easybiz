from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow.enums import ApproverType

_REGULARIZATION_WORKFLOW = {
    "request_type": "attendance.regularization",
    "name": "Attendance regularization approval",
    "steps": [
        {
            "order": 1,
            "name": "Manager",
            "approver_type": ApproverType.EMPLOYEE_MANAGER.value,
            "fallback_role": "attendance_admin",
        },
    ],
}


def seed_defaults():
    workflow_commands.register_default_definitions([_REGULARIZATION_WORKFLOW])

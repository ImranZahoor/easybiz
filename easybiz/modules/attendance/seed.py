from datetime import time

from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow.enums import ApproverType
from easybiz.modules.attendance.models import Shift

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
    if not Shift.objects.filter(code="general").exists():
        Shift.objects.create(code="general", name="General (9–5)", start_time=time(9, 0), end_time=time(17, 0),
                             expected_minutes=480, break_minutes=0, grace_in_minutes=10, grace_out_minutes=10,
                             min_overtime_minutes=30)

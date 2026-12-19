from easybiz.core.workflow import commands as workflow

_WORKFLOW = {
    "request_type": "timesheets.entry",
    "name": "Timesheet approval",
    "steps": [
        {"order": 1, "name": "Manager", "approver_type": "employee_manager", "on_empty": "skip"},
        {"order": 2, "name": "Approver", "approver_type": "role", "approver_ref": "timesheet_approver"},
    ],
}


def seed_defaults():
    workflow.register_default_definitions([_WORKFLOW])

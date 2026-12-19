from easybiz.core.workflow import commands as workflow

_WORKFLOW = {
    "request_type": "timesheets.entry",
    "name": "Timesheet approval",
    "steps": [
        {
            "order": 1,
            "name": "Manager",
            "approver_type": "employee_manager",
            "fallback_role": "timesheet_approver",
        },
    ],
}


def seed_defaults():
    workflow.register_default_definitions([_WORKFLOW])

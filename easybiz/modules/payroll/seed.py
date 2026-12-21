from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow.enums import ApproverType, StepRule

_RUN_WORKFLOW = {
    "request_type": "payroll.run",
    "name": "Pay run approval",
    "steps": [
        {
            "order": 1,
            "name": "Payroll approver",
            "approver_type": ApproverType.ROLE.value,
            "approver_ref": "payroll_approver",
            "fallback_role": "hr_admin",
            "rule": StepRule.ANY_OF.value,
            "min_approvals": 1,
            "require_context": [],
        },
    ],
}


def seed_defaults():
    workflow_commands.register_default_definitions([_RUN_WORKFLOW])

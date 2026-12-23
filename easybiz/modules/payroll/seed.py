from datetime import date

from easybiz.core.numbering import service as numbering
from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow.enums import ApproverType, StepRule
from easybiz.modules.payroll.enums import ComponentKind, ComponentMethod
from easybiz.modules.payroll.models import PayComponent

_MARKER_FROM = date(2020, 1, 1)
_LOP_COMPONENT = {
    "code": "lop",
    "name": "Loss of pay",
    "kind": ComponentKind.DEDUCTION.value,
    "method": ComponentMethod.FORMULA.value,
    "config": {"formula": "salary_amount / period_working_days * lop_days"},
    "prorated": False,
    "shown_on_payslip": True,
}
# A label-holder for engine-generated loan-recovery lines; never placed in a structure.
_LOAN_MARKER = {
    "code": "loan",
    "name": "Loan recovery",
    "kind": ComponentKind.DEDUCTION.value,
    "method": ComponentMethod.FIXED.value,
    "config": {"amount": "0"},
    "prorated": False,
    "shown_on_payslip": True,
}
# A label-holder for engine-generated back-dated arrears lines; never placed in a structure.
_ARREARS_MARKER = {
    "code": "arrears",
    "name": "Arrears",
    "kind": ComponentKind.EARNING.value,
    "method": ComponentMethod.FIXED.value,
    "config": {"amount": "0"},
    "prorated": False,
    "shown_on_payslip": True,
}
# A label-holder for engine-generated carry-forward recovery lines; never placed in a structure.
# Its deferrability + defer-priority are set by the engine (CARRYFORWARD_DEFER_PRIORITY), not here,
# so this spec stays a plain label that pre-0010 data migrations can also seed.
_CARRYFORWARD_MARKER = {
    "code": "carryforward",
    "name": "Carry-forward recovery",
    "kind": ComponentKind.DEDUCTION.value,
    "method": ComponentMethod.FIXED.value,
    "config": {"amount": "0"},
    "prorated": False,
    "shown_on_payslip": True,
}
# A label-holder for engine-generated overpayment-clawback lines; never placed in a structure.
_CLAWBACK_MARKER = {
    "code": "clawback",
    "name": "Overpayment clawback",
    "kind": ComponentKind.DEDUCTION.value,
    "method": ComponentMethod.FIXED.value,
    "config": {"amount": "0"},
    "prorated": False,
    "shown_on_payslip": True,
}

_NUMBER_SEQUENCES = [
    {"doc_type": "payroll_run", "format": "PR-{YYYY}-{SEQ}", "padding": 4, "reset_period": "yearly"},
    {"doc_type": "payslip", "format": "PS-{YYYY}-{SEQ}", "padding": 5, "reset_period": "yearly", "gapless": True},
    {"doc_type": "payroll_loan", "format": "LN-{YYYY}-{SEQ}", "padding": 4, "reset_period": "yearly"},
    {"doc_type": "payroll_clawback", "format": "CB-{YYYY}-{SEQ}", "padding": 4, "reset_period": "yearly"},
]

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


def seed_defaults(component_model=None):
    """Idempotent default seeding. `component_model` lets a data migration pass its historical
    PayComponent so an INSERT never references a column added by a later migration."""
    component = component_model or PayComponent
    numbering.register_defaults(_NUMBER_SEQUENCES)
    workflow_commands.register_default_definitions([_RUN_WORKFLOW])
    for spec in (_LOP_COMPONENT, _LOAN_MARKER, _ARREARS_MARKER, _CARRYFORWARD_MARKER, _CLAWBACK_MARKER):
        if not component.objects.filter(code=spec["code"]).exists():
            component.objects.create(effective_from=_MARKER_FROM, **spec)

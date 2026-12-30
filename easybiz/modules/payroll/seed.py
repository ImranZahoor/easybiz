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
# A label-holder for engine-generated piecework earning lines (Σ qty × operation rate from the
# piecework module); never placed in a structure. Only emitted when the PieceworkProvider is present.
_PIECEWORK_MARKER = {
    "code": "piecework",
    "name": "Piecework",
    "kind": ComponentKind.EARNING.value,
    "method": ComponentMethod.FIXED.value,
    "config": {"amount": "0"},
    "prorated": False,
    "shown_on_payslip": True,
}
# Editable FORMULA earnings a piece-worker structure includes (unlike the markers above). They read
# engine-injected inputs (piece_pay, worked_hours, ot_hours, min_wage_hourly, piece_hourly). Defaults
# are the Pakistan practice; an admin tunes the formulas (e.g. the `2` OT multiplier) per jurisdiction.
_PIECE_MAKEUP = {
    "code": "piece_makeup",
    "name": "Minimum-wage make-up",
    "kind": ComponentKind.EARNING.value,
    "method": ComponentMethod.FORMULA.value,
    "config": {"formula": "max(0, min_wage_hourly * worked_hours - piece_pay)"},
    "taxable": True,
    "prorated": False,
    "shown_on_payslip": True,
}
_PIECE_OT_PREMIUM = {
    "code": "piece_ot_premium",
    "name": "Piecework overtime premium",
    "kind": ComponentKind.EARNING.value,
    "method": ComponentMethod.FORMULA.value,
    "config": {"formula": "max(piece_hourly, min_wage_hourly) * (2 - 1) * ot_hours"},
    "taxable": True,
    "prorated": False,
    "shown_on_payslip": True,
}
_IDLE_PAY = {
    "code": "idle_pay",
    "name": "Idle / rest-break pay",
    "kind": ComponentKind.EARNING.value,
    "method": ComponentMethod.FORMULA.value,
    "config": {"formula": "idle_hours * min_wage_hourly"},  # non-productive time at >= minimum wage; editable
    "taxable": True,
    "prorated": False,
    "shown_on_payslip": True,
}

# Label-holders for engine-generated statutory lines; never placed in a structure. Income tax + the
# employee ("_ee") contributions are deductions; the employer ("_er") contributions are cost lines.
_STATUTORY_MARKERS = [
    ("income_tax", "Income tax", ComponentKind.DEDUCTION.value),
    ("eobi_ee", "EOBI (employee)", ComponentKind.DEDUCTION.value),
    ("eobi_er", "EOBI (employer)", ComponentKind.EMPLOYER_CONTRIBUTION.value),
    ("pf_ee", "Provident fund (employee)", ComponentKind.DEDUCTION.value),
    ("pf_er", "Provident fund (employer)", ComponentKind.EMPLOYER_CONTRIBUTION.value),
]

_PROVISIONAL = "provisional — verify against accountant golden payslips"
# PK tax year 2026 (Jul 2025–Jun 2026) salaried slabs: (annual lower, fixed tax, marginal rate).
_PK_TAX_YEAR = (date(2025, 7, 1), date(2026, 6, 30))
_PK_SLABS = [
    ("0", "0", "0"), ("600000", "0", "0.01"), ("1200000", "6000", "0.11"),
    ("2200000", "116000", "0.23"), ("3200000", "346000", "0.30"), ("4100000", "616000", "0.35"),
]
_STATUTORY_SCHEMES = [
    {"code": "eobi", "name": "EOBI", "base": "minimum_wage", "base_amount": "40000",
     "employee_rate": "0.01", "employer_rate": "0.05"},  # 2025-26 min wage Rs 40,000 → ee 400, er 2,000
    {"code": "pf", "name": "Provident Fund", "base": "basic",
     "employee_rate": "0.0833", "employer_rate": "0.0833"},
]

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
    for spec in (_LOP_COMPONENT, _LOAN_MARKER, _ARREARS_MARKER, _CARRYFORWARD_MARKER, _CLAWBACK_MARKER,
                 _PIECEWORK_MARKER, _PIECE_MAKEUP, _PIECE_OT_PREMIUM, _IDLE_PAY):
        if not component.objects.filter(code=spec["code"]).exists():
            component.objects.create(effective_from=_MARKER_FROM, **spec)
    for code, name, kind in _STATUTORY_MARKERS:
        if not component.objects.filter(code=code).exists():
            component.objects.create(code=code, name=name, kind=kind, method=ComponentMethod.FIXED.value,
                                     config={"amount": "0"}, effective_from=_MARKER_FROM, shown_on_payslip=True)


def seed_statutory(rule_set_model, slab_model, scheme_model):
    """Idempotent seeding of the provisional PK tax year + EOBI/PF schemes (disabled until a tenant
    enables them). Models are passed in so a data migration never references a later-added column."""
    from decimal import Decimal

    if not rule_set_model.objects.filter(country="PK", tax_year_start=_PK_TAX_YEAR[0]).exists():
        rs = rule_set_model.objects.create(
            country="PK", tax_year_start=_PK_TAX_YEAR[0], tax_year_end=_PK_TAX_YEAR[1],
            method="cumulative_averaging", periods_per_year=12, surcharge_rate=Decimal("0.09"),
            surcharge_threshold=Decimal("10000000"), rounding=Decimal("1"), active=False, note=_PROVISIONAL)
        for i, (lower, base, rate) in enumerate(_PK_SLABS):
            slab_model.objects.create(rule_set=rs, lower=Decimal(lower), base_tax=Decimal(base),
                                      rate=Decimal(rate), order=i)
    for spec in _STATUTORY_SCHEMES:
        if not scheme_model.objects.filter(code=spec["code"]).exists():
            scheme_model.objects.create(
                code=spec["code"], name=spec["name"], enabled=False, base=spec["base"],
                base_amount=Decimal(spec.get("base_amount", "0")), employee_rate=Decimal(spec["employee_rate"]),
                employer_rate=Decimal(spec["employer_rate"]), effective_from=_MARKER_FROM, note=_PROVISIONAL)

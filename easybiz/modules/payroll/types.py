from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from ninja import Schema

from easybiz.modules.payroll.enums import PaymentMethod, SalaryBasis

# --- Pay components ----------------------------------------------------------


class ComponentFields(Schema):
    code: str
    name: str
    kind: str
    method: str
    config: dict = {}
    prorated: bool = False
    taxable: bool = False
    shown_on_payslip: bool = True
    limits: dict = {}
    deferrable: bool = False
    deferral_priority: int = 100
    effective_from: date
    effective_to: date | None = None


class CreateComponentParams(ComponentFields):
    actor_id: UUID


class UpdateComponentParams(ComponentFields):
    actor_id: UUID
    component_id: UUID


# --- Salary structures -------------------------------------------------------


class StructureComponentIn(Schema):
    component_code: str
    order: int = 0
    config_override: dict = {}


class StructureFields(Schema):
    code: str
    name: str
    effective_from: date
    effective_to: date | None = None
    components: list[StructureComponentIn] = []


class CreateStructureParams(StructureFields):
    actor_id: UUID


class UpdateStructureParams(StructureFields):
    actor_id: UUID
    structure_id: UUID


# --- Pay groups --------------------------------------------------------------


class PayGroupFields(Schema):
    code: str
    name: str
    frequency: str = "monthly"
    proration: str = "calendar_days"
    hours_per_day: Decimal = Decimal("8")
    rounding: Decimal = Decimal("0.01")
    max_deduction_pct: Decimal = Decimal("1.00")
    min_net: Decimal = Decimal("0")


class CreatePayGroupParams(PayGroupFields):
    actor_id: UUID


class UpdatePayGroupParams(PayGroupFields):
    actor_id: UUID
    pay_group_id: UUID


# --- Employee salaries -------------------------------------------------------


class SalaryFields(Schema):
    employee_id: UUID
    effective_from: date
    effective_to: date | None = None
    structure_id: UUID | None = None
    pay_group_id: UUID | None = None
    basis: str = SalaryBasis.BASIC.value
    payment_method: str = PaymentMethod.BANK_TRANSFER.value
    amount: Decimal
    overrides: dict = {}
    currency: str = "PKR"


class CreateSalaryParams(SalaryFields):
    actor_id: UUID


class UpdateSalaryParams(SalaryFields):
    actor_id: UUID
    salary_id: UUID


# --- Pay runs ----------------------------------------------------------------


class RunFields(Schema):
    pay_group_id: UUID
    period_start: date
    period_end: date


class CreateRunParams(RunFields):
    actor_id: UUID


# --- request bodies (In) -----------------------------------------------------


class ComponentIn(ComponentFields):
    pass


class StructureIn(StructureFields):
    pass


class PayGroupIn(PayGroupFields):
    pass


class SalaryIn(SalaryFields):
    pass


class RunIn(RunFields):
    pass


class ValidateComponentIn(Schema):
    code: str
    method: str
    config: dict = {}


class OkOut(Schema):
    ok: bool = True


class PaymentMethodIn(Schema):
    payment_method: str


# --- Loans -------------------------------------------------------------------


class LoanFields(Schema):
    employee_id: UUID
    principal: Decimal
    installment: Decimal
    currency: str = "PKR"
    note: str = ""


class LoanIn(LoanFields):
    pass


class CreateLoanParams(LoanFields):
    actor_id: UUID


class CarryForwardOut(Schema):
    id: str
    employee_id: str
    component_code: str
    source_payslip_id: str
    original_amount: str
    balance: str
    status: str
    created_at: str

    @classmethod
    def of(cls, row) -> CarryForwardOut:
        return cls(
            id=str(row.id), employee_id=str(row.employee_id), component_code=row.component_code,
            source_payslip_id=str(row.source_payslip_id), original_amount=str(row.original_amount),
            balance=str(row.balance), status=row.status, created_at=row.created_at.isoformat(),
        )


class ClawbackApproveIn(Schema):
    instalment: Decimal


class ClawbackOut(Schema):
    id: str
    number: str
    employee_id: str
    source_payslip_id: str
    amount: str
    instalment: str
    balance: str
    currency: str
    status: str
    note: str

    @classmethod
    def of(cls, cb) -> ClawbackOut:
        return cls(
            id=str(cb.id), number=cb.number, employee_id=str(cb.employee_id),
            source_payslip_id=str(cb.source_payslip_id), amount=str(cb.amount), instalment=str(cb.instalment),
            balance=str(cb.balance), currency=cb.currency, status=cb.status, note=cb.note,
        )


class LoanOut(Schema):
    id: str
    number: str
    employee_id: str
    principal: str
    installment: str
    balance: str
    currency: str
    status: str
    note: str

    @classmethod
    def of(cls, loan) -> LoanOut:
        return cls(
            id=str(loan.id), number=loan.number, employee_id=str(loan.employee_id),
            principal=str(loan.principal), installment=str(loan.installment), balance=str(loan.balance),
            currency=loan.currency, status=loan.status, note=loan.note,
        )


# --- responses (Out) ---------------------------------------------------------


class ComponentOut(Schema):
    id: str
    code: str
    name: str
    kind: str
    method: str
    config: dict
    prorated: bool
    taxable: bool
    shown_on_payslip: bool
    limits: dict
    deferrable: bool
    deferral_priority: int
    effective_from: str
    effective_to: str | None

    @classmethod
    def of(cls, c) -> ComponentOut:
        return cls(
            id=str(c.id), code=c.code, name=c.name, kind=c.kind, method=c.method, config=c.config,
            prorated=c.prorated, taxable=c.taxable, shown_on_payslip=c.shown_on_payslip, limits=c.limits,
            deferrable=c.deferrable, deferral_priority=c.deferral_priority,
            effective_from=c.effective_from.isoformat(),
            effective_to=c.effective_to.isoformat() if c.effective_to else None,
        )


class StructureComponentOut(Schema):
    component_code: str
    order: int
    config_override: dict


class StructureOut(Schema):
    id: str
    code: str
    name: str
    effective_from: str
    effective_to: str | None
    components: list[StructureComponentOut]

    @classmethod
    def of(cls, s) -> StructureOut:
        return cls(
            id=str(s.id), code=s.code, name=s.name,
            effective_from=s.effective_from.isoformat(),
            effective_to=s.effective_to.isoformat() if s.effective_to else None,
            components=[
                StructureComponentOut(component_code=r.component_code, order=r.order, config_override=r.config_override)
                for r in s.components.all()
            ],
        )


class PayGroupOut(Schema):
    id: str
    code: str
    name: str
    frequency: str
    proration: str
    hours_per_day: str
    rounding: str
    max_deduction_pct: str
    min_net: str

    @classmethod
    def of(cls, g) -> PayGroupOut:
        return cls(
            id=str(g.id), code=g.code, name=g.name, frequency=g.frequency, proration=g.proration,
            hours_per_day=str(g.hours_per_day), rounding=str(g.rounding),
            max_deduction_pct=str(g.max_deduction_pct), min_net=str(g.min_net),
        )


class SalaryOut(Schema):
    id: str
    employee_id: str
    effective_from: str
    effective_to: str | None
    structure_id: str | None
    pay_group_id: str | None
    basis: str
    payment_method: str
    amount: str
    currency: str

    @classmethod
    def of(cls, s) -> SalaryOut:
        return cls(
            id=str(s.id), employee_id=str(s.employee_id), effective_from=s.effective_from.isoformat(),
            effective_to=s.effective_to.isoformat() if s.effective_to else None,
            structure_id=str(s.structure_id) if s.structure_id else None,
            pay_group_id=str(s.pay_group_id) if s.pay_group_id else None,
            basis=s.basis, payment_method=s.payment_method, amount=str(s.amount), currency=s.currency,
        )


class RunOut(Schema):
    id: str
    number: str
    pay_group_id: str
    pay_group_code: str
    period_start: str
    period_end: str
    status: str
    employee_count: int
    gross: str
    total_deductions: str
    net: str
    paid_at: str | None
    approval_request_id: str | None

    @classmethod
    def of(cls, r) -> RunOut:
        return cls(
            id=str(r.id), number=r.number, pay_group_id=str(r.pay_group_id), pay_group_code=r.pay_group.code,
            period_start=r.period_start.isoformat(), period_end=r.period_end.isoformat(), status=r.status,
            employee_count=r.employee_count, gross=str(r.gross), total_deductions=str(r.total_deductions),
            net=str(r.net), paid_at=r.paid_at.isoformat() if r.paid_at else None,
            approval_request_id=str(r.approval_request_id) if r.approval_request_id else None,
        )


class PayslipLineOut(Schema):
    sequence: int
    component_code: str
    kind: str
    method: str
    amount: str
    prorated: bool
    inputs: dict
    formula: str
    formula_result: str | None
    resolved_config: dict
    shown_on_payslip: bool
    deferrable: bool

    @classmethod
    def of(cls, line) -> PayslipLineOut:
        return cls(
            sequence=line.sequence, component_code=line.component_code, kind=line.kind, method=line.method,
            amount=str(line.amount), prorated=line.prorated, inputs=line.inputs, formula=line.formula,
            formula_result=str(line.formula_result) if line.formula_result is not None else None,
            resolved_config=line.resolved_config, shown_on_payslip=line.shown_on_payslip,
            deferrable=line.deferrable,
        )


class PayslipOut(Schema):
    id: str
    employee_id: str
    number: str
    period_start: str
    period_end: str
    payment_method: str
    status: str
    gross: str
    total_deductions: str
    net: str
    currency: str
    pay_run_id: str | None

    @classmethod
    def of(cls, p) -> PayslipOut:
        return cls(
            id=str(p.id), employee_id=str(p.employee_id), number=p.number,
            period_start=p.period_start.isoformat(), period_end=p.period_end.isoformat(),
            payment_method=p.payment_method, status=p.status, gross=str(p.gross),
            total_deductions=str(p.total_deductions), net=str(p.net), currency=p.currency,
            pay_run_id=str(p.pay_run_id) if p.pay_run_id else None,
        )


class PayslipDetailOut(PayslipOut):
    lines: list[PayslipLineOut]

    @classmethod
    def of(cls, p) -> PayslipDetailOut:
        base = PayslipOut.of(p).dict()
        return cls(**base, lines=[PayslipLineOut.of(line) for line in p.lines.all()])


# --- Tax + statutory ---------------------------------------------------------


class TaxSlabIn(Schema):
    lower: Decimal
    base_tax: Decimal = Decimal("0")
    rate: Decimal = Decimal("0")
    order: int = 0


class TaxSlabOut(TaxSlabIn):
    id: str

    @classmethod
    def of(cls, s) -> TaxSlabOut:
        return cls(id=str(s.id), lower=s.lower, base_tax=s.base_tax, rate=s.rate, order=s.order)


class TaxRuleSetIn(Schema):
    country: str = "PK"
    tax_year_start: date
    tax_year_end: date
    method: str = "cumulative_averaging"
    periods_per_year: int = 12
    surcharge_rate: Decimal = Decimal("0")
    surcharge_threshold: Decimal = Decimal("0")
    rounding: Decimal = Decimal("1")
    note: str = ""
    slabs: list[TaxSlabIn] = []


class TaxRuleSetOut(Schema):
    id: str
    country: str
    tax_year_start: str
    tax_year_end: str
    method: str
    periods_per_year: int
    surcharge_rate: Decimal
    surcharge_threshold: Decimal
    rounding: Decimal
    active: bool
    note: str
    slabs: list[TaxSlabOut]

    @classmethod
    def of(cls, rs) -> TaxRuleSetOut:
        return cls(
            id=str(rs.id), country=rs.country, tax_year_start=rs.tax_year_start.isoformat(),
            tax_year_end=rs.tax_year_end.isoformat(), method=rs.method, periods_per_year=rs.periods_per_year,
            surcharge_rate=rs.surcharge_rate, surcharge_threshold=rs.surcharge_threshold, rounding=rs.rounding,
            active=rs.active, note=rs.note, slabs=[TaxSlabOut.of(s) for s in rs.slabs.order_by("order")])


class StatutorySchemeIn(Schema):
    code: str
    name: str
    enabled: bool = False
    base: str = "basic"
    base_amount: Decimal = Decimal("0")
    employee_rate: Decimal = Decimal("0")
    employer_rate: Decimal = Decimal("0")
    employee_ceiling: Decimal | None = None
    employer_ceiling: Decimal | None = None
    effective_from: date
    effective_to: date | None = None
    note: str = ""


class StatutorySchemeOut(StatutorySchemeIn):
    id: str

    @classmethod
    def of(cls, s) -> StatutorySchemeOut:
        return cls(
            id=str(s.id), code=s.code, name=s.name, enabled=s.enabled, base=s.base, base_amount=s.base_amount,
            employee_rate=s.employee_rate, employer_rate=s.employer_rate, employee_ceiling=s.employee_ceiling,
            employer_ceiling=s.employer_ceiling, effective_from=s.effective_from,
            effective_to=s.effective_to, note=s.note)

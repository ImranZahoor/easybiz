import uuid
from decimal import Decimal

from django.db import models
from django.db.models import Q

from easybiz.modules.payroll.enums import (
    CarryForwardStatus,
    ClawbackStatus,
    ComponentKind,
    ComponentMethod,
    LoanStatus,
    PaymentMethod,
    PayFrequency,
    PayRunStatus,
    PayslipStatus,
    ProrationMethod,
    SalaryBasis,
    StatutoryBase,
    TaxMethod,
)

MONEY = dict(max_digits=19, decimal_places=4)


class PayComponent(models.Model):
    """An effective-dated pay element (earning/deduction/…) and how its amount is produced."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=24, choices=ComponentKind.choices())
    method = models.CharField(max_length=16, choices=ComponentMethod.choices())
    config = models.JSONField(default=dict, blank=True)
    taxable = models.BooleanField(default=False)
    counts_overtime = models.BooleanField(default=False)
    eobi = models.BooleanField(default=False)
    prorated = models.BooleanField(default=False)
    shown_on_payslip = models.BooleanField(default=True)
    frequency = models.CharField(max_length=16, choices=PayFrequency.choices(), default=PayFrequency.MONTHLY.value)
    limits = models.JSONField(default=dict, blank=True)
    deferrable = models.BooleanField(default=False)  # may this deduction be deferred to meet the net floor
    deferral_priority = models.PositiveSmallIntegerField(default=100)  # higher defers first when the floor bites
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["code", "effective_from"], name="uniq_component_code_from")
        ]


class SalaryStructure(models.Model):
    """An effective-dated template grouping components (Staff/Worker/Management)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=200)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["code", "effective_from"], name="uniq_structure_code_from")
        ]


class StructureComponent(models.Model):
    """A component in a structure, in display order, with an optional config override."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    structure = models.ForeignKey(SalaryStructure, on_delete=models.CASCADE, related_name="components")
    component_code = models.CharField(max_length=40)
    order = models.PositiveSmallIntegerField(default=0)
    config_override = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["order"]


class PayGroup(models.Model):
    """A pay cycle: frequency + proration basis + work calendar + hours/day."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    frequency = models.CharField(max_length=16, choices=PayFrequency.choices(), default=PayFrequency.MONTHLY.value)
    proration = models.CharField(max_length=16, choices=ProrationMethod.choices(), default=ProrationMethod.CALENDAR_DAYS.value)
    work_calendar_id = models.UUIDField(null=True, blank=True)
    hours_per_day = models.DecimalField(max_digits=6, decimal_places=2, default=8)
    rounding = models.DecimalField(max_digits=19, decimal_places=4, default=Decimal("0.01"))  # currency step for line amounts
    max_deduction_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("1.00"))  # cap: deductions <= pct*gross
    min_net = models.DecimalField(**MONEY, default=0)  # net floor deferrable deductions may not breach (0 = off)


class EmployeeSalary(models.Model):
    """An effective-dated salary assignment for an employee: a structure + amount + overrides."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    structure = models.ForeignKey(SalaryStructure, on_delete=models.PROTECT, null=True, blank=True)
    pay_group = models.ForeignKey(PayGroup, on_delete=models.PROTECT, null=True, blank=True)
    basis = models.CharField(max_length=8, choices=SalaryBasis.choices(), default=SalaryBasis.BASIC.value)
    payment_method = models.CharField(
        max_length=16, choices=PaymentMethod.choices(), default=PaymentMethod.BANK_TRANSFER.value
    )
    amount = models.DecimalField(**MONEY)
    overrides = models.JSONField(default=dict, blank=True)
    currency = models.CharField(max_length=3, default="PKR")
    reason = models.CharField(max_length=200, blank=True, default="")
    approved_by = models.UUIDField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee_id", "effective_from"], name="uniq_salary_emp_from")
        ]


class EmployeeLoan(models.Model):
    """A loan/advance recovered by a fixed installment each pay run until the balance clears."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.CharField(max_length=40, blank=True, default="")
    employee_id = models.UUIDField(db_index=True)
    principal = models.DecimalField(**MONEY)
    installment = models.DecimalField(**MONEY)
    balance = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="PKR")
    status = models.CharField(max_length=10, choices=LoanStatus.choices(), default=LoanStatus.ACTIVE.value)
    note = models.CharField(max_length=200, blank=True, default="")
    created_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class PayRun(models.Model):
    """A payroll run over a pay group for a period: the batch that computes, is approved, and paid."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.CharField(max_length=40, blank=True, default="")
    pay_group = models.ForeignKey(PayGroup, on_delete=models.PROTECT)
    period_start = models.DateField()
    period_end = models.DateField()
    status = models.CharField(max_length=20, choices=PayRunStatus.choices(), default=PayRunStatus.DRAFT.value)
    created_by = models.UUIDField(null=True, blank=True)
    approval_request_id = models.UUIDField(null=True, blank=True)
    gross = models.DecimalField(**MONEY, default=0)
    total_deductions = models.DecimalField(**MONEY, default=0)
    net = models.DecimalField(**MONEY, default=0)
    employee_count = models.PositiveIntegerField(default=0)
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["pay_group", "period_start"], name="uniq_run_group_period")
        ]


class PayrollInput(models.Model):
    """A uniform input record — every source (device, scan, sheet) produces this shape."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField()
    input_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    source_key = models.CharField(max_length=200, unique=True)
    period_start = models.DateField()
    period_end = models.DateField()


class Payslip(models.Model):
    """A computed payslip for one employee + period. One per (employee, pay group, period start)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    pay_group = models.ForeignKey(PayGroup, on_delete=models.PROTECT)
    period_start = models.DateField()
    period_end = models.DateField()
    pay_run = models.ForeignKey(PayRun, on_delete=models.PROTECT, null=True, blank=True, related_name="payslips")
    number = models.CharField(max_length=40, blank=True, default="")
    payment_method = models.CharField(
        max_length=16, choices=PaymentMethod.choices(), default=PaymentMethod.BANK_TRANSFER.value
    )
    status = models.CharField(max_length=12, choices=PayslipStatus.choices(), default=PayslipStatus.COMPUTED.value)
    currency = models.CharField(max_length=3, default="PKR")
    gross = models.DecimalField(**MONEY, default=0)
    total_deductions = models.DecimalField(**MONEY, default=0)
    net = models.DecimalField(**MONEY, default=0)
    settled_entitlement = models.DecimalField(**MONEY, null=True, blank=True)  # arrears baseline; None => entitlement_of
    computed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["employee_id", "pay_group", "period_start"], name="uniq_payslip_emp_group_period"
            )
        ]


class PayslipLine(models.Model):
    """One component on a payslip, self-explaining: inputs, formula, result, resolved config, rule version."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    payslip = models.ForeignKey(Payslip, on_delete=models.CASCADE, related_name="lines")
    sequence = models.PositiveSmallIntegerField(default=0)
    component_code = models.CharField(max_length=40)
    component_version_id = models.UUIDField()
    kind = models.CharField(max_length=24, choices=ComponentKind.choices())
    method = models.CharField(max_length=16, choices=ComponentMethod.choices())
    amount = models.DecimalField(**MONEY)
    prorated = models.BooleanField(default=False)
    inputs = models.JSONField(default=dict, blank=True)
    formula = models.CharField(max_length=500, blank=True, default="")
    formula_result = models.DecimalField(**MONEY, null=True, blank=True)
    resolved_config = models.JSONField(default=dict, blank=True)
    shown_on_payslip = models.BooleanField(default=True)
    deferrable = models.BooleanField(default=False)  # excluded from entitlement; may defer under the net floor
    taxable = models.BooleanField(default=False)  # snapshot: did this earning count toward taxable income

    class Meta:
        ordering = ["sequence"]


class ClawbackObligation(models.Model):
    """A detected overpayment of a prior paid period, recovered by instalment once approved."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.CharField(max_length=40, blank=True, default="")
    employee_id = models.UUIDField(db_index=True)
    source_payslip_id = models.UUIDField()
    amount = models.DecimalField(**MONEY)
    instalment = models.DecimalField(**MONEY, default=0)
    balance = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="PKR")
    status = models.CharField(max_length=20, choices=ClawbackStatus.choices(), default=ClawbackStatus.PENDING_APPROVAL.value)
    note = models.CharField(max_length=200, blank=True, default="")
    approved_by = models.UUIDField(null=True, blank=True)
    detected_at = models.DateTimeField(auto_now_add=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["source_payslip_id"],
                condition=Q(status__in=[ClawbackStatus.PENDING_APPROVAL.value, ClawbackStatus.ACTIVE.value]),
                name="uniq_open_clawback_per_source",
            )
        ]


class DeductionCarryForward(models.Model):
    """A deduction amount deferred to keep net above the floor, recovered FIFO in later periods."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    component_code = models.CharField(max_length=40)
    source_payslip_id = models.UUIDField()
    original_amount = models.DecimalField(**MONEY)
    balance = models.DecimalField(**MONEY)
    status = models.CharField(max_length=10, choices=CarryForwardStatus.choices(), default=CarryForwardStatus.OPEN.value)
    created_at = models.DateTimeField(auto_now_add=True)


class TaxRuleSet(models.Model):
    """An effective-dated income-tax rule set for a country + tax year (slabs + surcharge)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    country = models.CharField(max_length=2, default="PK")
    tax_year_start = models.DateField()
    tax_year_end = models.DateField()
    method = models.CharField(max_length=24, choices=TaxMethod.choices(), default=TaxMethod.CUMULATIVE_AVERAGING.value)
    periods_per_year = models.PositiveSmallIntegerField(default=12)
    surcharge_rate = models.DecimalField(**MONEY, default=0)
    surcharge_threshold = models.DecimalField(**MONEY, default=0)  # annual taxable above which surcharge applies (0 = none)
    rounding = models.DecimalField(**MONEY, default=Decimal("1"))  # currency step for the tax amount
    active = models.BooleanField(default=False)
    note = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["country", "tax_year_start"], name="uniq_taxruleset_country_year")
        ]


class TaxSlab(models.Model):
    """One bracket of a TaxRuleSet: fixed tax at `lower` plus `rate` on income above it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    rule_set = models.ForeignKey(TaxRuleSet, on_delete=models.CASCADE, related_name="slabs")
    lower = models.DecimalField(**MONEY)
    base_tax = models.DecimalField(**MONEY, default=0)
    rate = models.DecimalField(**MONEY, default=0)
    order = models.PositiveSmallIntegerField(default=0)


class StatutoryScheme(models.Model):
    """A per-tenant statutory contribution scheme (EOBI, Provident Fund): employee + employer rates."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=200)
    enabled = models.BooleanField(default=False)
    base = models.CharField(max_length=16, choices=StatutoryBase.choices(), default=StatutoryBase.BASIC.value)
    base_amount = models.DecimalField(**MONEY, default=0)  # used when base = minimum_wage / fixed
    employee_rate = models.DecimalField(**MONEY, default=0)
    employer_rate = models.DecimalField(**MONEY, default=0)
    employee_ceiling = models.DecimalField(**MONEY, null=True, blank=True)
    employer_ceiling = models.DecimalField(**MONEY, null=True, blank=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    note = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["code", "effective_from"], name="uniq_statutory_code_from")
        ]

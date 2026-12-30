from decimal import Decimal
from uuid import UUID

from django.db.models import Sum

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll.engine import effective
from easybiz.modules.payroll.enums import CarryForwardStatus, ClawbackStatus, LoanStatus, PayRunStatus
from easybiz.modules.payroll.reconcile import sync_run_from_request
from easybiz.modules.payroll.models import (
    ClawbackObligation,
    DeductionCarryForward,
    EmployeeLoan,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayRun,
    Payslip,
    SalaryStructure,
    StatutoryScheme,
    TaxRuleSet,
)

# --- public reads ------------------------------------------------------------


def active_tax_rule_set(period_end) -> TaxRuleSet | None:
    """The single active tax rule set whose tax-year window contains `period_end`; None when no
    set matches or more than one does (ambiguous — the caller surfaces it rather than guessing)."""
    matches = list(TaxRuleSet.objects.filter(
        active=True, tax_year_start__lte=period_end, tax_year_end__gte=period_end)[:2])
    return matches[0] if len(matches) == 1 else None


def ytd_taxable(employee_id, pay_group_id, rule_set, before_period_end):
    """(taxable earnings so far, paid-payslip count, income tax so far) for the employee on this pay
    group within the rule set's tax year, over payslips paid before the current period."""
    from easybiz.modules.payroll.enums import ComponentKind, PayslipStatus
    from easybiz.modules.payroll.models import PayslipLine

    slips = Payslip.objects.filter(
        employee_id=employee_id, pay_group_id=pay_group_id, status=PayslipStatus.PAID.value,
        period_start__gte=rule_set.tax_year_start, period_end__lte=rule_set.tax_year_end,
        period_end__lt=before_period_end)
    lines = PayslipLine.objects.filter(payslip__in=slips)
    taxable = lines.filter(kind=ComponentKind.EARNING.value, taxable=True).aggregate(s=Sum("amount"))["s"] or Decimal(0)
    tax_paid = lines.filter(component_code="income_tax").aggregate(s=Sum("amount"))["s"] or Decimal(0)
    return taxable, slips.count(), tax_paid


def income_tax_for(employee_id, pay_group, rule_set, period_end, this_period_taxable):
    """This period's income tax, or None for a non-monthly pay group (tax is monthly-only in v1)."""
    from easybiz.modules.payroll.enums import PayFrequency
    from easybiz.modules.payroll import tax as tax_calc

    if pay_group.frequency != PayFrequency.MONTHLY.value:
        return None
    taxable_prior, paid_count, tax_paid = ytd_taxable(employee_id, pay_group.id, rule_set, period_end)
    return tax_calc.income_tax(this_period_taxable, taxable_prior, paid_count, tax_paid, rule_set)


def active_schemes(period_end):
    """The statutory scheme version in force for each code on the period-end date — the latest
    effective version per code, included only if that version is enabled (so a later disabled
    version turns the scheme off)."""
    from django.db.models import Q
    rows = StatutoryScheme.objects.filter(effective_from__lte=period_end).filter(
        Q(effective_to__isnull=True) | Q(effective_to__gte=period_end)).order_by("code", "-effective_from")
    seen, out = set(), []
    for row in rows:
        if row.code in seen:
            continue
        seen.add(row.code)
        if row.enabled:
            out.append(row)
    return out


def minimum_wage(as_of) -> Decimal | None:
    """The monthly statutory minimum wage in force on `as_of`: the `base_amount` of the active
    `minimum_wage`-based scheme(s). None when no such scheme is enabled; the max if several differ
    (most protective). Single source of truth — the same value EOBI and the piece make-up floor use."""
    from easybiz.modules.payroll.enums import StatutoryBase
    amounts = [s.base_amount for s in active_schemes(as_of) if s.base == StatutoryBase.MINIMUM_WAGE.value]
    return max(amounts) if amounts else None


def all_tax_rule_sets() -> list[TaxRuleSet]:
    return list(TaxRuleSet.objects.order_by("-tax_year_start", "country"))


def tax_rule_set(rule_set_id) -> TaxRuleSet | None:
    return TaxRuleSet.objects.filter(id=rule_set_id).first()


def all_statutory_schemes() -> list[StatutoryScheme]:
    return list(StatutoryScheme.objects.order_by("code", "-effective_from"))


def all_components() -> list[PayComponent]:
    return list(PayComponent.objects.order_by("code", "-effective_from"))


def all_structures() -> list[SalaryStructure]:
    return list(SalaryStructure.objects.order_by("code", "-effective_from"))


def structure_components(structure: SalaryStructure):
    return list(structure.components.all())


def all_pay_groups() -> list[PayGroup]:
    return list(PayGroup.objects.order_by("code"))


def employee_salaries(employee_id: UUID | None = None) -> list[EmployeeSalary]:
    qs = EmployeeSalary.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("employee_id", "-effective_from"))


# --- internal lookups (return models for the command layer) ------------------


def component(component_id: UUID) -> PayComponent | None:
    return PayComponent.objects.filter(id=component_id).first()


def structure(structure_id: UUID) -> SalaryStructure | None:
    return SalaryStructure.objects.filter(id=structure_id).first()


def pay_group(pay_group_id: UUID) -> PayGroup | None:
    return PayGroup.objects.filter(id=pay_group_id).first()


def salary(salary_id: UUID) -> EmployeeSalary | None:
    return EmployeeSalary.objects.filter(id=salary_id).first()


def all_runs() -> list[PayRun]:
    return list(PayRun.objects.select_related("pay_group").order_by("-period_start", "-created_at"))


def run(run_id: UUID) -> PayRun | None:
    return PayRun.objects.filter(id=run_id).select_related("pay_group").first()


def run_detail(run_id: UUID) -> PayRun | None:
    """A run, reconciling its status from the approval request first if it is still pending (so a
    returned/cancelled request — which fires no handler callback — surfaces as draft)."""
    payrun = run(run_id)
    if payrun is not None and payrun.status == PayRunStatus.PENDING_APPROVAL:
        sync_run_from_request(payrun)
    return payrun


def run_payslips(payrun: PayRun) -> list[Payslip]:
    return list(payrun.payslips.order_by("employee_id"))


def all_payslips(employee_id: UUID | None = None) -> list[Payslip]:
    qs = Payslip.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("-period_start", "employee_id"))


def own_payslips(employee_id: UUID) -> list[Payslip]:
    return all_payslips(employee_id=employee_id)


def payslip_detail(payslip_id: UUID) -> Payslip | None:
    return Payslip.objects.filter(id=payslip_id).prefetch_related("lines").first()


def all_loans(employee_id: UUID | None = None) -> list[EmployeeLoan]:
    qs = EmployeeLoan.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("-created_at"))


def loan(loan_id: UUID) -> EmployeeLoan | None:
    return EmployeeLoan.objects.filter(id=loan_id).first()


def active_loans(employee_id: UUID) -> list[EmployeeLoan]:
    """Active loans for an employee, in a stable recovery order (oldest first)."""
    return list(
        EmployeeLoan.objects.filter(employee_id=employee_id, status=LoanStatus.ACTIVE.value).order_by("created_at", "number")
    )


def open_carry_forward(employee_id: UUID) -> list[DeductionCarryForward]:
    """Open carry-forward rows for an employee, oldest first (FIFO recovery order)."""
    return list(
        DeductionCarryForward.objects.filter(
            employee_id=employee_id, status=CarryForwardStatus.OPEN.value, balance__gt=0
        ).order_by("created_at")
    )


def active_clawbacks(employee_id: UUID) -> list[ClawbackObligation]:
    """Active clawback obligations for an employee, in a stable recovery order (oldest first)."""
    return list(
        ClawbackObligation.objects.filter(
            employee_id=employee_id, status=ClawbackStatus.ACTIVE.value
        ).order_by("created_at", "number")
    )


def all_clawbacks(employee_id: UUID | None = None, status: str | None = None) -> list[ClawbackObligation]:
    """Clawback obligations (newest first), optionally filtered by employee and/or status."""
    qs = ClawbackObligation.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if status is not None:
        qs = qs.filter(status=status)
    return list(qs.order_by("-created_at"))


def clawback(clawback_id: UUID) -> ClawbackObligation | None:
    return ClawbackObligation.objects.filter(id=clawback_id).first()


def all_carry_forward(employee_id: UUID | None = None) -> list[DeductionCarryForward]:
    """Open carry-forward rows (newest first), optionally filtered to one employee — the read view."""
    qs = DeductionCarryForward.objects.filter(status=CarryForwardStatus.OPEN.value, balance__gt=0)
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("-created_at"))


def run_members(payrun: PayRun) -> list[EmployeeSalary]:
    """The effective salary of every employee paid in the run's group for its period — resolved with
    the engine's latest-start-covering semantics at as_of=max(period_start, hire), re-asserting the
    group so a membership row can't pull in a wrong-group salary."""
    provider = capabilities.get(EmployeeProvider)
    members: list[EmployeeSalary] = []
    emp_ids = set(
        EmployeeSalary.objects.filter(pay_group=payrun.pay_group).values_list("employee_id", flat=True)
    )
    for employee_id in emp_ids:
        info = provider.get(employee_id)
        if info is None:
            continue
        as_of = max(payrun.period_start, info.hire_date)
        sal = effective(EmployeeSalary.objects.filter(employee_id=employee_id), as_of)
        if sal is not None and sal.pay_group_id == payrun.pay_group_id:
            members.append(sal)
    return members

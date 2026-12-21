from uuid import UUID

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll.engine import effective
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayRun,
    SalaryStructure,
)

# --- public reads ------------------------------------------------------------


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

from uuid import UUID

from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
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

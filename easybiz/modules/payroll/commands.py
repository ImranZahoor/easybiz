from django.db import transaction

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.modules.payroll import formula, queries
from easybiz.modules.payroll.enums import ComponentMethod
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)
from easybiz.modules.payroll.types import (
    CreateComponentParams,
    CreatePayGroupParams,
    CreateSalaryParams,
    CreateStructureParams,
    StructureFields,
    UpdateComponentParams,
    UpdatePayGroupParams,
    UpdateSalaryParams,
    UpdateStructureParams,
)

# Names the formula namespace reserves (pay constants + the employee attributes the engine exposes).
# A component code may not collide with these, so formula names resolve unambiguously.
RESERVED_NAMES = {
    "divisor_days",
    "hours_per_day",
    "days_in_service",
    "grade",
    "worker_type",
    "work_province",
    "status",
}


class PayrollError(DomainError):
    """A payroll domain-rule violation (maps to its HTTP status via the API handler)."""

    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message, status)


def component_deps(method: str, config: dict, codes: set[str]) -> set[str]:
    """The other component codes a component depends on (for cycle detection / ordering)."""
    if method == ComponentMethod.PERCENT:
        return set(config.get("of", [])) & codes
    if method == ComponentMethod.FORMULA:
        return formula.variables(config.get("formula", "")) & codes
    return set()


def validate_component(code: str, method: str, config: dict) -> None:
    """Reject a component whose code is reserved or whose dependencies form a cycle across components."""
    if code in RESERVED_NAMES:
        raise PayrollError(f"component code {code!r} is a reserved name")
    codes = set(PayComponent.objects.values_list("code", flat=True)) | {code}
    deps = {c.code: component_deps(c.method, c.config, codes) for c in PayComponent.objects.all()}
    deps[code] = component_deps(method, config, codes)
    formula.topological_order(deps)  # raises FormulaError on a cycle


def component_fields(params) -> dict:
    return dict(
        code=params.code, name=params.name, kind=params.kind, method=params.method,
        config=params.config, prorated=params.prorated, taxable=params.taxable,
        shown_on_payslip=params.shown_on_payslip, limits=params.limits,
        effective_from=params.effective_from, effective_to=params.effective_to,
    )


def create_component(params: CreateComponentParams) -> PayComponent:
    validate_component(params.code, params.method, params.config)
    if PayComponent.objects.filter(code=params.code, effective_from=params.effective_from).exists():
        raise PayrollError(f"component {params.code!r} already exists from {params.effective_from}", 409)
    component = PayComponent.objects.create(**component_fields(params))
    audit.record(params.actor_id, "payroll.component.created", entity="component", entity_id=str(component.id))
    return component


def update_component(params: UpdateComponentParams) -> PayComponent:
    component = queries.component(params.component_id)
    if component is None:
        raise PayrollError("component not found", 404)
    validate_component(params.code, params.method, params.config)
    for field, value in component_fields(params).items():
        setattr(component, field, value)
    component.save()
    audit.record(params.actor_id, "payroll.component.updated", entity="component", entity_id=str(component.id))
    return component


def set_structure_components(structure: SalaryStructure, rows: list[StructureFields]) -> None:
    """Replace a structure's component rows with ``rows`` (component_code, order, config_override)."""
    structure.components.all().delete()
    for row in rows:
        StructureComponent.objects.create(
            structure=structure, component_code=row.component_code, order=row.order,
            config_override=row.config_override,
        )


def create_structure(params: CreateStructureParams) -> SalaryStructure:
    if SalaryStructure.objects.filter(code=params.code, effective_from=params.effective_from).exists():
        raise PayrollError(f"structure {params.code!r} already exists from {params.effective_from}", 409)
    with transaction.atomic():
        structure = SalaryStructure.objects.create(
            code=params.code, name=params.name,
            effective_from=params.effective_from, effective_to=params.effective_to,
        )
        set_structure_components(structure, params.components)
    audit.record(params.actor_id, "payroll.structure.created", entity="structure", entity_id=str(structure.id))
    return structure


def update_structure(params: UpdateStructureParams) -> SalaryStructure:
    structure = queries.structure(params.structure_id)
    if structure is None:
        raise PayrollError("structure not found", 404)
    with transaction.atomic():
        structure.code = params.code
        structure.name = params.name
        structure.effective_from = params.effective_from
        structure.effective_to = params.effective_to
        structure.save()
        set_structure_components(structure, params.components)
    audit.record(params.actor_id, "payroll.structure.updated", entity="structure", entity_id=str(structure.id))
    return structure


def pay_group_fields(params) -> dict:
    return dict(
        code=params.code, name=params.name, frequency=params.frequency, proration=params.proration,
        hours_per_day=params.hours_per_day, rounding=params.rounding,
    )


def create_pay_group(params: CreatePayGroupParams) -> PayGroup:
    if PayGroup.objects.filter(code=params.code).exists():
        raise PayrollError(f"pay group {params.code!r} already exists", 409)
    group = PayGroup.objects.create(**pay_group_fields(params))
    audit.record(params.actor_id, "payroll.paygroup.created", entity="paygroup", entity_id=str(group.id))
    return group


def update_pay_group(params: UpdatePayGroupParams) -> PayGroup:
    group = queries.pay_group(params.pay_group_id)
    if group is None:
        raise PayrollError("pay group not found", 404)
    for field, value in pay_group_fields(params).items():
        setattr(group, field, value)
    group.save()
    audit.record(params.actor_id, "payroll.paygroup.updated", entity="paygroup", entity_id=str(group.id))
    return group


def salary_fields(params) -> dict:
    return dict(
        employee_id=params.employee_id, effective_from=params.effective_from,
        effective_to=params.effective_to, structure_id=params.structure_id,
        pay_group_id=params.pay_group_id, basis=params.basis, payment_method=params.payment_method,
        amount=params.amount, overrides=params.overrides, currency=params.currency,
    )


def create_salary(params: CreateSalaryParams) -> EmployeeSalary:
    if EmployeeSalary.objects.filter(
        employee_id=params.employee_id, effective_from=params.effective_from
    ).exists():
        raise PayrollError("a salary with that effective date already exists for the employee", 409)
    sal = EmployeeSalary.objects.create(**salary_fields(params))
    audit.record(params.actor_id, "payroll.salary.created", entity="salary", entity_id=str(sal.id))
    return sal


def update_salary(params: UpdateSalaryParams) -> EmployeeSalary:
    sal = queries.salary(params.salary_id)
    if sal is None:
        raise PayrollError("salary not found", 404)
    for field, value in salary_fields(params).items():
        setattr(sal, field, value)
    sal.save()
    audit.record(params.actor_id, "payroll.salary.updated", entity="salary", entity_id=str(sal.id))
    return sal

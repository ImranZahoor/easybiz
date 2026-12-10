from uuid import UUID

from django.db import transaction

from easybiz.core.api.refs import label_users
from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.events import service as events
from easybiz.core.org import service as org
from easybiz.modules.hr import queries
from easybiz.modules.hr.models import Education, Employee, Experience, Position
from easybiz.modules.hr.types import (
    CreateEmployeeParams,
    EducationIn,
    EducationOut,
    EmployeeOut,
    ExperienceIn,
    ExperienceOut,
)


class HrError(DomainError):
    """An HR domain-rule violation (maps to its HTTP status via the API handler)."""


def create_position(
    title: str,
    grade: str | None = None,
    *,
    code: str | None = None,
    description: str = "",
    actor_id: UUID,
) -> Position:
    """Create a position; `code`, if given, must be unique."""
    if code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    position = Position.objects.create(title=title, code=code, grade=grade, description=description)
    audit.record(actor_id, "hr.position.created", entity="position", entity_id=str(position.id))
    return position


def update_position(position_id: UUID, changes: dict, actor_id: UUID) -> Position:
    """Edit a position; only keys present in `changes` are touched."""
    position = queries.get_position(position_id)
    if position is None:
        raise HrError("position not found", 404)
    code = changes.get("code")
    if code and code != position.code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    fields = [f for f in ("title", "code", "grade", "description", "is_active") if f in changes]
    for field in fields:
        setattr(position, field, changes[field])
    if fields:
        position.save(update_fields=fields)
    audit.record(actor_id, "hr.position.updated", entity="position", entity_id=str(position.id))
    return position


def _employee_out(employee: Employee) -> EmployeeOut:
    """Serialize an employee; `user_id` labels from core users, `manager_id` from employees."""
    labels: dict[str, str] = {}
    if employee.user_id:
        labels.update(label_users([employee.user_id]))
    if employee.manager_id:
        labels.update(queries.employee_labels([employee.manager_id]))
    return EmployeeOut.of(employee, labels)


def _resolve_position(position_id) -> Position | None:
    if position_id is None:
        return None
    position = queries.get_position(position_id)
    if position is None:
        raise HrError("position not found", 404)
    return position


def create_employee(params: CreateEmployeeParams) -> EmployeeOut:
    """Create an employee; `employee_no` and a live `user_id` link must each be unique (409)."""
    if queries.employee_no_exists(params.employee_no):
        raise HrError(f"employee_no {params.employee_no!r} already exists", 409)
    if params.user_id and queries.user_id_in_use(params.user_id):
        raise HrError("user is already linked to an employee", 409)
    if params.org_unit_id is not None:
        org.get_unit(params.org_unit_id)
    position = _resolve_position(params.position_id)
    fields = params.model_dump(exclude={"actor_id", "position_id"})
    with transaction.atomic():
        employee = Employee.objects.create(position=position, **fields)
        audit.record(
            params.actor_id, "hr.employee.created", entity="employee", entity_id=str(employee.id)
        )
        events.publish(
            "hr.employee.hired",
            {
                "employee_id": str(employee.id),
                "user_id": str(employee.user_id) if employee.user_id else None,
            },
            producer="hr",
        )
    return _employee_out(employee)


def update_employee(employee_id: UUID, changes: dict, actor_id: UUID) -> EmployeeOut:
    """Edit an employee; only keys present in `changes` are touched."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    employee_no = changes.get("employee_no")
    if (
        employee_no
        and employee_no != employee.employee_no
        and queries.employee_no_exists(employee_no)
    ):
        raise HrError(f"employee_no {employee_no!r} already exists", 409)
    new_user_id = changes.get("user_id")
    if (
        new_user_id
        and new_user_id != employee.user_id
        and queries.user_id_in_use(new_user_id)
    ):
        raise HrError("user is already linked to an employee", 409)
    if "org_unit_id" in changes and changes["org_unit_id"] is not None:
        org.get_unit(changes["org_unit_id"])

    update_fields: list[str] = []
    if "position_id" in changes:
        employee.position = _resolve_position(changes["position_id"])
        update_fields.append("position")
    for field, value in changes.items():
        if field == "position_id":
            continue
        setattr(employee, field, value)
        update_fields.append(field)

    if update_fields:
        with transaction.atomic():
            employee.save(update_fields=[*update_fields, "updated_at"])
            audit.record(
                actor_id, "hr.employee.updated", entity="employee", entity_id=str(employee.id)
            )
            events.publish(
                "hr.employee.updated",
                {
                    "employee_id": str(employee.id),
                    "user_id": str(employee.user_id) if employee.user_id else None,
                },
                producer="hr",
            )
    return _employee_out(employee)


def clear_user_link(user_id: UUID) -> None:
    """Clear a removed member's employee link; the employee row is kept (idempotent)."""
    Employee.objects.filter(user_id=user_id).update(user_id=None)


def add_education(employee_id: UUID, params: EducationIn) -> EducationOut:
    """Add an education record to an employee's profile."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    education = Education.objects.create(employee=employee, **params.model_dump())
    return EducationOut.of(education)


def update_education(employee_id: UUID, edu_id: UUID, changes: dict) -> EducationOut:
    """Edit an education record belonging to the employee; only keys in `changes` are touched."""
    education = queries.get_education(employee_id, edu_id)
    if education is None:
        raise HrError("education record not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(education, field, value)
    if fields:
        education.save(update_fields=fields)
    return EducationOut.of(education)


def remove_education(employee_id: UUID, edu_id: UUID) -> None:
    """Remove an education record belonging to the employee."""
    education = queries.get_education(employee_id, edu_id)
    if education is None:
        raise HrError("education record not found", 404)
    education.delete()


def add_experience(employee_id: UUID, params: ExperienceIn) -> ExperienceOut:
    """Add a work-experience record to an employee's profile."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    experience = Experience.objects.create(employee=employee, **params.model_dump())
    return ExperienceOut.of(experience)


def update_experience(employee_id: UUID, exp_id: UUID, changes: dict) -> ExperienceOut:
    """Edit a work-experience record of the employee; only keys in `changes` are touched."""
    experience = queries.get_experience(employee_id, exp_id)
    if experience is None:
        raise HrError("experience record not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(experience, field, value)
    if fields:
        experience.save(update_fields=fields)
    return ExperienceOut.of(experience)


def remove_experience(employee_id: UUID, exp_id: UUID) -> None:
    """Remove a work-experience record belonging to the employee."""
    experience = queries.get_experience(employee_id, exp_id)
    if experience is None:
        raise HrError("experience record not found", 404)
    experience.delete()

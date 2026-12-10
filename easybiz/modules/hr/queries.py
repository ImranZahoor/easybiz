from datetime import date
from uuid import UUID

from django.db.models import Q

from easybiz.modules.hr.enums import EmployeeStatus
from easybiz.modules.hr.models import (
    Contract,
    CustomField,
    Education,
    Employee,
    EmploymentEvent,
    Experience,
    LeaveType,
    Position,
)


def list_positions() -> list[Position]:
    return list(Position.objects.order_by("title"))


def get_position(position_id: UUID) -> Position | None:
    return Position.objects.filter(id=position_id).first()


def position_code_exists(code: str) -> bool:
    return Position.objects.filter(code=code).exists()


def list_employees() -> list[Employee]:
    return list(Employee.objects.order_by("employee_no"))


def get_employee(employee_id: UUID) -> Employee | None:
    return Employee.objects.filter(id=employee_id).first()


def employee_for_user(user_id: UUID) -> Employee | None:
    return Employee.objects.filter(user_id=user_id).first()


def list_active(on: date, org_unit_id: UUID | None = None) -> list[Employee]:
    """Employees still active on ``on``: not terminated, or terminated after ``on``."""
    qs = Employee.objects.filter(
        ~Q(status=EmployeeStatus.TERMINATED.value) | Q(termination_date__gt=on)
    )
    if org_unit_id is not None:
        qs = qs.filter(org_unit_id=org_unit_id)
    return list(qs.order_by("employee_no"))


def employee_labels(employee_ids) -> dict[str, str]:
    """Map employee ids to display labels in one query; unknown ids are absent."""
    ids = {str(eid) for eid in employee_ids}
    return {str(e.id): e.display_label for e in Employee.objects.filter(id__in=ids)}


def employee_no_exists(employee_no: str) -> bool:
    return Employee.objects.filter(employee_no=employee_no).exists()


def user_id_in_use(user_id: UUID) -> bool:
    """Whether a live (non-terminated) employee is already linked to this user."""
    return (
        Employee.objects.filter(user_id=user_id)
        .exclude(status=EmployeeStatus.TERMINATED.value)
        .exists()
    )


def list_custom_fields() -> list[CustomField]:
    return list(CustomField.objects.order_by("order", "label"))


def custom_field_key_exists(key: str) -> bool:
    return CustomField.objects.filter(key=key).exists()


def list_education(employee_id: UUID) -> list[Education]:
    return list(Education.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_education(employee_id: UUID, education_id: UUID) -> Education | None:
    return Education.objects.filter(id=education_id, employee_id=employee_id).first()


def list_experience(employee_id: UUID) -> list[Experience]:
    return list(Experience.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_experience(employee_id: UUID, experience_id: UUID) -> Experience | None:
    return Experience.objects.filter(id=experience_id, employee_id=employee_id).first()


def list_contracts(employee_id: UUID) -> list[Contract]:
    return list(Contract.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_contract(employee_id: UUID, contract_id: UUID) -> Contract | None:
    return Contract.objects.filter(id=contract_id, employee_id=employee_id).first()


def employee_history(employee_id: UUID) -> list[EmploymentEvent]:
    return list(EmploymentEvent.objects.filter(employee_id=employee_id).order_by("-created_at"))


def list_leave_types() -> list[LeaveType]:
    return list(LeaveType.objects.order_by("name"))


def get_leave_type(leave_type_id: UUID) -> LeaveType | None:
    return LeaveType.objects.filter(id=leave_type_id).first()


def leave_type_by_code(code: str) -> LeaveType | None:
    return LeaveType.objects.filter(code=code).first()


def leave_type_code_exists(code: str) -> bool:
    return LeaveType.objects.filter(code=code).exists()

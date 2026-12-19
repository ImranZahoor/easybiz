from datetime import date
from uuid import UUID

from easybiz.core.contracts import EmployeeInfo, EmployeeProvider
from easybiz.core.kernel import capabilities, extensions
from easybiz.modules.hr import queries
from easybiz.modules.hr.commands import HrBuiltinLeaveValidator
from easybiz.modules.hr.models import Employee


def _to_info(employee: Employee) -> EmployeeInfo:
    return EmployeeInfo(
        id=employee.id,
        number=employee.employee_no,
        full_name=f"{employee.first_name} {employee.last_name}".strip(),
        email=employee.email or None,
        user_id=employee.user_id,
        org_unit_id=employee.org_unit_id,
        status=employee.status,
        hire_date=employee.hire_date,
        termination_date=employee.termination_date,
        grade=employee.position.grade if employee.position_id else None,
        worker_type=employee.worker_type,
        work_province=employee.work_province,
        contractor_id=employee.contractor_id,
    )


class HrEmployeeProvider:
    """Employee lookup and listing over HR's own queries (EmployeeProvider)."""

    def get(self, employee_id: UUID) -> EmployeeInfo | None:
        employee = queries.get_employee(employee_id)
        return _to_info(employee) if employee is not None else None

    def find_by_user(self, user_id: UUID) -> EmployeeInfo | None:
        employee = queries.employee_for_user(user_id)
        return _to_info(employee) if employee is not None else None

    def list_active(self, on: date, org_unit_id: UUID | None = None) -> list[EmployeeInfo]:
        return [_to_info(e) for e in queries.list_active(on, org_unit_id)]


capabilities.register(EmployeeProvider, HrEmployeeProvider(), "hr", version="1.1.0")
extensions.register("hr.leave_validators", HrBuiltinLeaveValidator(), "hr")

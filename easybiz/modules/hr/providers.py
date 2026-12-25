from datetime import date
from uuid import UUID

from decimal import Decimal

from easybiz.core.contracts import (
    BankAccountInfo,
    CalendarProvider,
    EmployeeInfo,
    EmployeePayDetails,
    EmployeeProvider,
    LeaveProvider,
    PayDetails,
)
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
        grade=employee.position.grade.code if (employee.position_id and employee.position.grade_id) else None,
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

    def manager_chain(self, user_id: UUID, levels: int) -> list[UUID]:
        """User ids up the submitter's manager chain (cycle-safe, up to `levels`)."""
        employee = queries.employee_for_user(user_id)
        chain: list[UUID] = []
        seen: set = set()
        while employee is not None and employee.manager_id and len(chain) < levels:
            if employee.manager_id in seen:
                break
            seen.add(employee.manager_id)
            manager = queries.get_employee(employee.manager_id)
            if manager is None:
                break
            if manager.user_id:
                chain.append(manager.user_id)
            employee = manager
        return chain


class HrEmployeePayDetails:
    """Pay-sensitive employee data for authorized payroll use (EmployeePayDetails)."""

    def get(self, employee_id: UUID) -> PayDetails | None:
        employee = queries.get_employee(employee_id)
        if employee is None:
            return None
        accounts = [
            BankAccountInfo(
                id=a.id,
                bank_name=a.bank_name,
                account_title=a.account_title,
                account_number=a.account_number,
                iban=a.iban,
                is_primary=a.is_primary,
            )
            for a in queries.approved_bank_accounts(employee_id)
        ]
        return PayDetails(employee_id=employee.id, national_id=employee.national_id, accounts=accounts)


class HrLeaveProvider:
    """Serves approved unpaid-leave days + calendar working-days to payroll (LOP)."""

    def unpaid_leave_days(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.unpaid_leave_days(employee_id, start, end)

    def working_days(self, start: date, end: date) -> Decimal:
        return queries.working_days_in(start, end)


class HrCalendarProvider:
    """Per-date weekend/holiday/approved-leave classification for the default work calendar."""

    def is_weekend(self, d: date) -> bool:
        return queries.is_weekend(d)

    def is_holiday(self, d: date) -> bool:
        return queries.is_holiday(d)

    def approved_leave_on(self, employee_id: UUID, d: date) -> str | None:
        return queries.approved_leave_on(employee_id, d)


capabilities.register(EmployeeProvider, HrEmployeeProvider(), "hr", version="1.2.0")
capabilities.register(EmployeePayDetails, HrEmployeePayDetails(), "hr", version="1.0.0")
capabilities.register(LeaveProvider, HrLeaveProvider(), "hr", version="1.0.0")
capabilities.register(CalendarProvider, HrCalendarProvider(), "hr", version="1.0.0")
extensions.register("hr.leave_validators", HrBuiltinLeaveValidator(), "hr")

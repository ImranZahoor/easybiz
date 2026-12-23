from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.attendance import queries


class AttendanceWorkedTime:
    """Worked time derived from resolved AttendanceDay rows."""

    def worked_days(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.worked_days(employee_id, start, end)

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.worked_hours(employee_id, start, end)

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.overtime_hours(employee_id, start, end)

    def approved_overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.approved_overtime_hours(employee_id, start, end)

    def late_count(self, employee_id: UUID, start: date, end: date) -> int:
        return queries.late_count(employee_id, start, end)

    def unpaid_absence_days(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.unpaid_absence_days(employee_id, start, end)


capabilities.register(WorkedTimeProvider, AttendanceWorkedTime(), "attendance", version="1.2.0")

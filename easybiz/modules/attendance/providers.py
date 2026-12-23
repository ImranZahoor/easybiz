from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import WorkedTimeProvider
from easybiz.core.kernel import capabilities


class AttendanceWorkedTime:
    """Worked time from resolved attendance days. Stub until the resolver lands (plan task 9)."""

    def worked_days(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return Decimal(0)

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return Decimal(0)

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return Decimal(0)

    def late_count(self, employee_id: UUID, start: date, end: date) -> int:
        return 0


capabilities.register(WorkedTimeProvider, AttendanceWorkedTime(), "attendance", version="1.0.0")

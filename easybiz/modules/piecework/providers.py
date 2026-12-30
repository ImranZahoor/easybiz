from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import PieceworkProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework import queries


class PieceworkPay:
    """Capability impl: piece pay + captured worked hours for a worker over a window (to payroll)."""

    def piece_pay(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.piece_pay(employee_id, start, end)

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.worked_hours(employee_id, start, end)

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.overtime_hours(employee_id, start, end)

    def idle_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.idle_hours(employee_id, start, end)


capabilities.register(PieceworkProvider, PieceworkPay(), "piecework", version="1.2.0")

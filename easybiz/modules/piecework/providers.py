from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import PieceworkProvider, ProductionProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework import queries


class PieceworkPay:
    """Capability impl: piece pay (own + line share) and worked-hours passthrough, consumed by payroll."""

    def piece_pay(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.piece_pay(employee_id, start, end)

    def _hours(self, method: str, employee_id: UUID, start: date, end: date) -> Decimal:
        production = capabilities.get(ProductionProvider, range=">=1.0.0", optional=True)
        return getattr(production, method)(employee_id, start, end) if production is not None else Decimal(0)

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return self._hours("worked_hours", employee_id, start, end)

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return self._hours("overtime_hours", employee_id, start, end)

    def idle_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return self._hours("idle_hours", employee_id, start, end)


capabilities.register(PieceworkProvider, PieceworkPay(), "piecework", version="1.2.0")

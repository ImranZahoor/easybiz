from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import PieceworkProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework import queries


class PieceworkPay:
    """Capability impl: piece pay for a worker over a window (provided to payroll)."""

    def piece_pay(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.piece_pay(employee_id, start, end)


capabilities.register(PieceworkProvider, PieceworkPay(), "piecework", version="1.0.0")

from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import ProducedLine, ProductionProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.production import queries


class Production:
    """Capability impl: shop-floor facts (accepted output + hours) for the piecework pay module."""

    def accepted_production(self, employee_id: UUID, start: date, end: date) -> list[ProducedLine]:
        return queries.accepted_production(employee_id, start, end)

    def team_production(self, org_unit_id: UUID, start: date, end: date) -> list[ProducedLine]:
        return queries.team_production(org_unit_id, start, end)

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.worked_hours(employee_id, start, end)

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.overtime_hours(employee_id, start, end)

    def idle_hours(self, employee_id: UUID, start: date, end: date) -> Decimal:
        return queries.idle_hours(employee_id, start, end)


capabilities.register(ProductionProvider, Production(), "production", version="1.0.0")

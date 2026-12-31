from collections import defaultdict
from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db.models import Sum

from easybiz.core.contracts import ProducedLine
from easybiz.modules.production.models import (
    Operation,
    ProductionEntry,
    Rejection,
    TeamProduction,
    TeamRejection,
    WorkedHours,
)


def list_operations() -> list[Operation]:
    return list(Operation.objects.order_by("code"))


def get_operation(operation_id: UUID) -> Operation | None:
    return Operation.objects.filter(id=operation_id).first()


def list_production(employee_id: UUID | None = None, start: date | None = None, end: date | None = None):
    qs = ProductionEntry.objects.order_by("-work_date", "operation_code")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if start is not None:
        qs = qs.filter(work_date__gte=start)
    if end is not None:
        qs = qs.filter(work_date__lte=end)
    return list(qs)


def list_rejections(employee_id: UUID | None = None):
    qs = Rejection.objects.order_by("-work_date", "operation_code")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs)


def list_worked_hours(employee_id: UUID | None = None):
    qs = WorkedHours.objects.order_by("-work_date")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs)


def list_team_production(org_unit_id: UUID | None = None):
    qs = TeamProduction.objects.order_by("-work_date", "operation_code")
    if org_unit_id is not None:
        qs = qs.filter(org_unit_id=org_unit_id)
    return list(qs)


def _net_lines(produced_rows, rejected_rows) -> list[ProducedLine]:
    """Net (produced − rejected) per (operation_code, work_date) as ProducedLine rows for pay."""
    net: dict[tuple[str, date], Decimal] = defaultdict(Decimal)
    for r in produced_rows:
        net[(r.operation_code, r.work_date)] += r.quantity
    for r in rejected_rows:
        net[(r.operation_code, r.work_date)] -= r.quantity
    return [ProducedLine(operation_code=code, work_date=wd, quantity=qty) for (code, wd), qty in net.items()]


def accepted_production(employee_id: UUID, start: date, end: date) -> list[ProducedLine]:
    """A worker's accepted output (produced − own rejections) per operation per day in the window."""
    window = {"work_date__gte": start, "work_date__lte": end}
    produced = ProductionEntry.objects.filter(employee_id=employee_id, **window)
    rejected = Rejection.objects.filter(employee_id=employee_id, **window)
    return _net_lines(produced, rejected)


def list_team_rejections(org_unit_id: UUID | None = None):
    qs = TeamRejection.objects.order_by("-work_date", "operation_code")
    if org_unit_id is not None:
        qs = qs.filter(org_unit_id=org_unit_id)
    return list(qs)


def team_production(org_unit_id: UUID, start: date, end: date) -> list[ProducedLine]:
    """A line's collective accepted output per operation per day: team production net of team rejections."""
    window = {"work_date__gte": start, "work_date__lte": end}
    produced = TeamProduction.objects.filter(org_unit_id=org_unit_id, **window)
    rejected = TeamRejection.objects.filter(org_unit_id=org_unit_id, **window)
    return _net_lines(produced, rejected)


def _hours_sum(employee_id: UUID, start: date, end: date, field: str) -> Decimal:
    total = WorkedHours.objects.filter(
        employee_id=employee_id, work_date__gte=start, work_date__lte=end
    ).aggregate(total=Sum(field))["total"]
    return total or Decimal(0)


def worked_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    return _hours_sum(employee_id, start, end, "hours")


def overtime_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    return _hours_sum(employee_id, start, end, "overtime_hours")


def idle_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    return _hours_sum(employee_id, start, end, "idle_hours")

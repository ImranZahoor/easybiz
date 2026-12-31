from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.core.contracts import EmployeeProvider, ProductionProvider, WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework.models import LineSplit, Rate


def list_rates() -> list[Rate]:
    """Every rate version, newest-effective first per operation code."""
    return list(Rate.objects.order_by("operation_code", "-effective_from"))


def get_rate(rate_id: UUID) -> Rate | None:
    return Rate.objects.filter(id=rate_id).first()


def list_line_splits() -> list[LineSplit]:
    return list(LineSplit.objects.order_by("org_unit_id"))


def _rate_at(rows_newest_first: list[Rate], as_of: date) -> Decimal | None:
    for r in rows_newest_first:
        if r.effective_from <= as_of:
            return r.rate
    return None


def _rates_for(codes) -> dict[str, list[Rate]]:
    by_code: dict[str, list[Rate]] = {}
    if codes:
        for r in Rate.objects.filter(operation_code__in=codes).order_by("operation_code", "-effective_from"):
            by_code.setdefault(r.operation_code, []).append(r)
    return by_code


def _value(lines) -> Decimal:
    """Σ line.quantity × rate effective on the line's work_date (lines from ProductionProvider)."""
    by_code = _rates_for({line.operation_code for line in lines})
    total = Decimal(0)
    for line in lines:
        rate = _rate_at(by_code.get(line.operation_code, []), line.work_date)
        if rate is not None:
            total += line.quantity * rate
    return total


def _member_hours(production, worked_time, employee_id: UUID, start: date, end: date) -> Decimal:
    if worked_time is not None:
        hrs = worked_time.worked_hours(employee_id, start, end) + worked_time.approved_overtime_hours(employee_id, start, end)
        if hrs > 0:
            return hrs
    return production.worked_hours(employee_id, start, end) + production.overtime_hours(employee_id, start, end)


def _team_share(employee_id: UUID, org_unit_id: UUID, start: date, end: date, production, employees, worked_time) -> Decimal:
    # The member set is the line's active members as of period end — the SAME set for every member, so
    # shares reconcile to exactly the team pool. A worker not in that set (e.g. left before period end)
    # gets no team share; their own production still pays via the individual path.
    members = [m.id for m in employees.list_active(end, org_unit_id)]
    if not members or employee_id not in members:
        return Decimal(0)
    team_total = _value(production.team_production(org_unit_id, start, end))
    if team_total == 0:
        return Decimal(0)
    split = LineSplit.objects.filter(org_unit_id=org_unit_id).first()
    if split is not None and split.allocation_method == LineSplit.HOURS_WEIGHTED:
        hours = {m: _member_hours(production, worked_time, m, start, end) for m in members}
        denom = sum(hours.values(), Decimal(0))
        if denom > 0:
            return team_total * hours.get(employee_id, Decimal(0)) / denom
        # no logged hours for anyone → equal split
    return team_total / len(members)


def piece_pay(employee_id: UUID, start: date, end: date) -> Decimal:
    """Total piece pay: own accepted output valued at the rate-at-work_date, plus the worker's share of
    their line's (org unit's) collective output. Facts come from ProductionProvider; membership from HR."""
    production = capabilities.get(ProductionProvider, range=">=1.0.0", optional=True)
    if production is None:
        return Decimal(0)
    own = max(_value(production.accepted_production(employee_id, start, end)), Decimal(0))  # clamp own; team can't be negative
    employees = capabilities.get(EmployeeProvider, optional=True)
    emp = employees.get(employee_id) if employees is not None else None
    org_unit_id = emp.org_unit_id if emp is not None else None
    if org_unit_id is None:
        return own
    worked_time = capabilities.get(WorkedTimeProvider, range=">=1.2.0", optional=True)
    return own + _team_share(employee_id, org_unit_id, start, end, production, employees, worked_time)

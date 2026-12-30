from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db.models import Q, Sum

from easybiz.core.contracts import WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework.models import (
    Operation,
    ProductionEntry,
    Rejection,
    Team,
    TeamMember,
    TeamProduction,
    WorkedHours,
)


def effective(qs, as_of: date):
    """The latest row in `qs` with effective_from <= as_of (local copy; piecework must not import
    payroll, which owns the shared helper — payroll depends on piecework, not the reverse)."""
    return qs.filter(effective_from__lte=as_of).order_by("-effective_from").first()


def list_operations() -> list[Operation]:
    """Every operation version, newest-effective first per code (full history)."""
    return list(Operation.objects.order_by("code", "-effective_from"))


def get_operation(operation_id: UUID) -> Operation | None:
    return Operation.objects.filter(id=operation_id).first()


def effective_operation(code: str, as_of: date) -> Operation | None:
    return effective(Operation.objects.filter(code=code, is_active=True), as_of)


def list_production(employee_id: UUID | None = None, start: date | None = None, end: date | None = None):
    qs = ProductionEntry.objects.order_by("-work_date", "operation_code")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if start is not None:
        qs = qs.filter(work_date__gte=start)
    if end is not None:
        qs = qs.filter(work_date__lte=end)
    return list(qs)


def _rate_at(versions_newest_first: list[Operation], as_of: date) -> Decimal | None:
    """The rate effective at `as_of` from a code's versions (newest-effective first). is_active is a
    catalog concern — whether to offer the operation for new entries — not whether already-logged work
    is paid, so pay ignores it: retiring an operation never silently zeroes past production."""
    for op in versions_newest_first:
        if op.effective_from <= as_of:
            return op.rate
    return None


def _op_at(by_code: dict, code: str, as_of: date) -> Operation | None:
    for op in by_code.get(code, []):  # newest-effective first
        if op.effective_from <= as_of:
            return op
    return None


def total_pieces(employee_id: UUID, start: date, end: date) -> Decimal:
    """Normalized piece count for a worker's production over the window: Σ quantity × pieces_per_unit
    of the operation effective on each entry's work_date. Reporting only (unaffected by pay)."""
    entries = list(ProductionEntry.objects.filter(employee_id=employee_id, work_date__gte=start, work_date__lte=end))
    by_code = _rates_for({e.operation_code for e in entries})
    total = Decimal(0)
    for entry in entries:
        op = _op_at(by_code, entry.operation_code, entry.work_date)
        if op is not None:
            total += entry.quantity * op.pieces_per_unit
    return total


def list_rejections(employee_id: UUID | None = None, start: date | None = None, end: date | None = None):
    qs = Rejection.objects.order_by("-work_date", "operation_code")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if start is not None:
        qs = qs.filter(work_date__gte=start)
    if end is not None:
        qs = qs.filter(work_date__lte=end)
    return list(qs)


def _valued(rows, by_code: dict) -> Decimal:
    """Σ row.quantity × (operation rate effective at the row's work_date)."""
    total = Decimal(0)
    for row in rows:
        rate = _rate_at(by_code.get(row.operation_code, []), row.work_date)
        if rate is not None:
            total += row.quantity * rate
    return total


def _rates_for(codes) -> dict:
    by_code: dict[str, list[Operation]] = {}
    if codes:
        for op in Operation.objects.filter(code__in=codes).order_by("code", "-effective_from"):  # one query, all versions
            by_code.setdefault(op.code, []).append(op)
    return by_code


def _individual_pay(employee_id: UUID, start: date, end: date) -> Decimal:
    """Own accepted output: Σ produced×rate − Σ rejected×rate, clamped at zero."""
    produced = list(ProductionEntry.objects.filter(employee_id=employee_id, work_date__gte=start, work_date__lte=end))
    rejected = list_rejections(employee_id, start, end)
    if not produced:
        return Decimal(0)
    by_code = _rates_for({r.operation_code for r in produced} | {r.operation_code for r in rejected})
    return max(_valued(produced, by_code) - _valued(rejected, by_code), Decimal(0))


def list_teams() -> list[Team]:
    return list(Team.objects.order_by("code").prefetch_related("members"))


def list_team_production(team_id: UUID | None = None):
    qs = TeamProduction.objects.order_by("-work_date", "operation_code")
    if team_id is not None:
        qs = qs.filter(team_id=team_id)
    return list(qs)


def team_piece_pay(team: Team, start: date, end: date) -> Decimal:
    """A team's collective piece pay for the window: Σ team production × rate-at-work_date."""
    rows = list(TeamProduction.objects.filter(team=team, work_date__gte=start, work_date__lte=end))
    return _valued(rows, _rates_for({r.operation_code for r in rows}))


def members_in_period(team: Team, start: date, end: date) -> list[UUID]:
    """Distinct employee_ids whose membership window overlaps [start, end]."""
    rows = TeamMember.objects.filter(team=team, effective_from__lte=end).filter(
        Q(effective_to__isnull=True) | Q(effective_to__gte=start))
    return list({m.employee_id for m in rows})


def member_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    """Total hours a worker was present for the window: attendance (worked + approved OT) when present
    and > 0, else the piecework WorkedHours log (regular + overtime)."""
    attendance = capabilities.get(WorkedTimeProvider, range=">=1.2.0", optional=True)
    if attendance is not None:
        hrs = attendance.worked_hours(employee_id, start, end) + attendance.approved_overtime_hours(employee_id, start, end)
        if hrs > 0:
            return hrs
    return worked_hours(employee_id, start, end) + overtime_hours(employee_id, start, end)


def member_share(employee_id: UUID, team: Team, start: date, end: date) -> Decimal:
    """A member's share of the team's piece pay under the team's allocation method."""
    members = members_in_period(team, start, end)
    if not members:
        return Decimal(0)
    total = team_piece_pay(team, start, end)
    if team.allocation_method == Team.HOURS_WEIGHTED:
        hours = {m: member_hours(m, start, end) for m in members}
        denom = sum(hours.values(), Decimal(0))
        if denom > 0:
            return total * hours.get(employee_id, Decimal(0)) / denom  # non-member → 0 (safe if called standalone)
        # no logged hours for anyone → fall back to an equal split
    return total / len(members)


def piece_pay(employee_id: UUID, start: date, end: date) -> Decimal:
    """Total piece pay for a worker: own accepted output plus their share of every team they belong to
    in the window. A team-only member (no individual production) still earns their team share."""
    total = _individual_pay(employee_id, start, end)
    team_ids = {m.team_id for m in TeamMember.objects.filter(
        employee_id=employee_id, effective_from__lte=end
    ).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=start))}  # distinct teams (dedupe rejoins)
    # is_active is not filtered here on purpose: deactivating a team must not zero pay for production
    # already logged under it (same principle as a retired operation still paying past work).
    for team in Team.objects.filter(id__in=team_ids):
        total += member_share(employee_id, team, start, end)
    return total


def list_worked_hours(employee_id: UUID | None = None, start: date | None = None, end: date | None = None):
    qs = WorkedHours.objects.order_by("-work_date")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if start is not None:
        qs = qs.filter(work_date__gte=start)
    if end is not None:
        qs = qs.filter(work_date__lte=end)
    return list(qs)


def _hours_sum(employee_id: UUID, start: date, end: date, field: str) -> Decimal:
    total = WorkedHours.objects.filter(
        employee_id=employee_id, work_date__gte=start, work_date__lte=end
    ).aggregate(total=Sum(field))["total"]
    return total or Decimal(0)


def worked_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    """Regular hours captured for the worker in the window (excludes overtime)."""
    return _hours_sum(employee_id, start, end, "hours")


def overtime_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    return _hours_sum(employee_id, start, end, "overtime_hours")


def idle_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    """Non-productive hours captured for the worker in the window (paid separately at >= min wage)."""
    return _hours_sum(employee_id, start, end, "idle_hours")

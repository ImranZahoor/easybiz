from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db.models import Sum

from easybiz.modules.piecework.models import Operation, ProductionEntry, Rejection, WorkedHours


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


def piece_pay(employee_id: UUID, start: date, end: date) -> Decimal:
    """Pay on accepted output: Σ produced×rate − Σ rejected×rate over the window, each valued at the
    operation rate effective on the row's work_date. Clamped at zero (rejects can't drive pay negative)."""
    produced = list(ProductionEntry.objects.filter(employee_id=employee_id, work_date__gte=start, work_date__lte=end))
    rejected = list_rejections(employee_id, start, end)
    if not produced:
        return Decimal(0)
    codes = {r.operation_code for r in produced} | {r.operation_code for r in rejected}
    by_code: dict[str, list[Operation]] = {}
    for op in Operation.objects.filter(code__in=codes).order_by("code", "-effective_from"):  # one query, all versions
        by_code.setdefault(op.code, []).append(op)
    net = _valued(produced, by_code) - _valued(rejected, by_code)
    return max(net, Decimal(0))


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

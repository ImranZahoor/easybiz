from datetime import date
from decimal import Decimal
from uuid import UUID

from easybiz.modules.piecework.models import Operation, ProductionEntry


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


def piece_pay(employee_id: UUID, start: date, end: date) -> Decimal:
    """Sum of quantity x (operation rate effective at the entry's work_date) over the window."""
    entries = list(ProductionEntry.objects.filter(employee_id=employee_id, work_date__gte=start, work_date__lte=end))
    if not entries:
        return Decimal(0)
    codes = {e.operation_code for e in entries}
    by_code: dict[str, list[Operation]] = {}
    for op in Operation.objects.filter(code__in=codes).order_by("code", "-effective_from"):  # one query, all versions
        by_code.setdefault(op.code, []).append(op)
    total = Decimal(0)
    for entry in entries:
        rate = _rate_at(by_code.get(entry.operation_code, []), entry.work_date)
        if rate is not None:
            total += entry.quantity * rate
    return total

from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db import IntegrityError

from easybiz.core.audit import service as audit
from easybiz.modules.piecework import queries
from easybiz.modules.piecework.errors import PieceworkError
from easybiz.modules.piecework.models import LineSplit, Rate


def create_rate(operation_code: str, rate, effective_from: date, *, actor_id: UUID) -> Rate:
    """Add a rate version for an operation. (operation_code, effective_from) is unique — a same-date dupe is 409."""
    if Rate.objects.filter(operation_code=operation_code, effective_from=effective_from).exists():
        raise PieceworkError(f"operation {operation_code!r} already has a rate effective {effective_from}", 409)
    try:
        row = Rate.objects.create(operation_code=operation_code, rate=Decimal(str(rate)), effective_from=effective_from)
    except IntegrityError:  # concurrent insert of the same (code, effective_from)
        raise PieceworkError(f"operation {operation_code!r} already has a rate effective {effective_from}", 409)
    audit.record(actor_id, "piecework.rate.created", entity="rate", entity_id=str(row.id))
    return row


def update_rate(rate_id: UUID, rate, *, actor_id: UUID) -> Rate:
    """Correct a rate version's amount (a new rate as of a date is a new row via create_rate)."""
    row = queries.get_rate(rate_id)
    if row is None:
        raise PieceworkError("rate not found", 404)
    row.rate = Decimal(str(rate))
    row.save(update_fields=["rate"])
    audit.record(actor_id, "piecework.rate.updated", entity="rate", entity_id=str(row.id))
    return row


def set_line_split(org_unit_id: UUID, allocation_method: str, *, actor_id: UUID) -> LineSplit:
    """Upsert a line's split rule (equal | hours_weighted)."""
    if allocation_method not in (LineSplit.EQUAL, LineSplit.HOURS_WEIGHTED):
        raise PieceworkError(f"unknown allocation method {allocation_method!r}", 422)
    row, _ = LineSplit.objects.update_or_create(org_unit_id=org_unit_id, defaults={"allocation_method": allocation_method})
    audit.record(actor_id, "piecework.linesplit.set", entity="linesplit", entity_id=str(row.id))
    return row

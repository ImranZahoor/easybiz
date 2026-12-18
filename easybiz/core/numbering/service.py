from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from django.db import connection, transaction
from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.numbering.formatting import render_number, validate_format
from easybiz.core.numbering.models import NumberAllocation, NumberSequence


def _tenant_ctx() -> tuple[str, str]:
    from easybiz.core.tenancy.models import Tenant

    tenant = Tenant.objects.filter(schema_name=connection.schema_name).first()
    if tenant is None:
        return "", "UTC"
    return (tenant.slug or ""), (tenant.timezone or "UTC")


def _period_key(reset_period: str, local: datetime) -> str:
    if reset_period == "yearly":
        return f"{local.year:04d}"
    if reset_period == "monthly":
        return f"{local.year:04d}-{local.month:02d}"
    return ""


def configure(doc_type, *, format=None, padding=None, reset_period=None, gapless=None) -> NumberSequence:
    """Create or update a document type's numbering config; validates the format."""
    if format is not None:
        validate_format(format)
    row = NumberSequence.objects.filter(doc_type=doc_type).first()
    if row is None:
        if format is None:
            raise DomainError("a new number sequence needs a format", 400)
        row = NumberSequence(doc_type=doc_type, format=format)
    else:
        if gapless is False and row.gapless and row.current_value > 0:
            raise DomainError("cannot downgrade a used gapless sequence to fast", 400)
        if format is not None:
            row.format = format
    if padding is not None:
        row.padding = padding
    if reset_period is not None:
        row.reset_period = reset_period
    if gapless is not None:
        row.gapless = gapless
    row.save()
    return row


def register_defaults(specs: list[dict]) -> None:
    """Seed default sequences for doc types that don't exist yet; never overwrites config."""
    for spec in specs:
        if NumberSequence.objects.filter(doc_type=spec["doc_type"]).exists():
            continue
        validate_format(spec["format"])
        NumberSequence.objects.create(
            doc_type=spec["doc_type"],
            format=spec["format"],
            padding=spec.get("padding", 0),
            reset_period=spec.get("reset_period", "none"),
            gapless=spec.get("gapless", False),
        )


def next_number(doc_type, *, at=None, key=None) -> str:
    """Issue the next number for a document type (gapless or fast per its config)."""
    seq = NumberSequence.objects.filter(doc_type=doc_type).first()
    if seq is None:
        raise DomainError(f"unknown number sequence {doc_type!r}", 400)
    code, tz = _tenant_ctx()
    local = (at or timezone.now()).astimezone(ZoneInfo(tz))
    if not seq.gapless:
        raise NotImplementedError  # fast path added in Task 3
    if not connection.in_atomic_block:
        raise DomainError("gapless numbering must run inside a transaction", 400)
    with transaction.atomic():
        row = NumberSequence.objects.select_for_update().get(pk=seq.pk)
        if key:
            existing = NumberAllocation.objects.filter(doc_type=doc_type, key=key).first()
            if existing is not None:
                return existing.number
        period = _period_key(row.reset_period, local)
        if period and period > row.period_key:
            row.current_value = 0
            row.period_key = period
        row.current_value += 1
        number = render_number(
            row.format, row.current_value, padding=row.padding, at=local, tenant_code=code
        )
        row.save(update_fields=["current_value", "period_key", "updated_at"])
        if key:
            NumberAllocation.objects.create(doc_type=doc_type, key=key, number=number)
        return number

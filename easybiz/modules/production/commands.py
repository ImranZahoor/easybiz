from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

from django.db import IntegrityError

from easybiz.core.audit import service as audit
from easybiz.modules.production import queries
from easybiz.modules.production.errors import ProductionError
from easybiz.modules.production.models import (
    Operation,
    ProductionEntry,
    Rejection,
    TeamProduction,
    TeamRejection,
    WorkedHours,
)


def create_operation(code: str, name: str, unit: str = "piece", pieces_per_unit=1, *, actor_id: UUID) -> Operation:
    """Create a production task. `code` is unique (one identity per code)."""
    if Operation.objects.filter(code=code).exists():
        raise ProductionError(f"operation {code!r} already exists", 409)
    try:
        op = Operation.objects.create(code=code, name=name, unit=unit, pieces_per_unit=Decimal(str(pieces_per_unit)))
    except IntegrityError:  # concurrent create of the same code
        raise ProductionError(f"operation {code!r} already exists", 409)
    audit.record(actor_id, "production.operation.created", entity="operation", entity_id=str(op.id))
    return op


def update_operation(operation_id: UUID, changes: dict, *, actor_id: UUID) -> Operation:
    """Edit a task. `code` is immutable (keyed by value in production + rates)."""
    op = queries.get_operation(operation_id)
    if op is None:
        raise ProductionError("operation not found", 404)
    if "code" in changes and changes["code"] != op.code:
        raise ProductionError("operation code cannot be changed", 422)
    fields = []
    for field in ("name", "unit", "is_active"):
        if field in changes:
            setattr(op, field, changes[field])
            fields.append(field)
    if "pieces_per_unit" in changes:
        op.pieces_per_unit = Decimal(str(changes["pieces_per_unit"]))
        fields.append("pieces_per_unit")
    if fields:
        op.save(update_fields=fields)
    audit.record(actor_id, "production.operation.updated", entity="operation", entity_id=str(op.id))
    return op


def _idempotent(model, key, create, event, entity):
    existing = model.objects.filter(source_key=key).first()
    if existing is not None:
        return existing, False
    try:
        return create(), True
    except IntegrityError:  # concurrent replay of the same source_key
        return model.objects.get(source_key=key), False


def log_production(employee_id: UUID, operation_code: str, quantity, work_date: date, *,
                   actor_id: UUID, source_key: str | None = None) -> ProductionEntry:
    key = source_key or f"manual:{uuid4()}"
    row, created = _idempotent(ProductionEntry, key, lambda: ProductionEntry.objects.create(
        employee_id=employee_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
        work_date=work_date, source_key=key), "logged", "production_entry")
    if created:
        audit.record(actor_id, "production.entry.logged", entity="production_entry", entity_id=str(row.id))
    return row


def delete_production(entry_id: UUID, *, actor_id: UUID) -> None:
    entry = ProductionEntry.objects.filter(id=entry_id).first()
    if entry is None:
        raise ProductionError("production entry not found", 404)
    entry.delete()
    audit.record(actor_id, "production.entry.deleted", entity="production_entry", entity_id=str(entry_id))


def log_team_production(org_unit_id: UUID, operation_code: str, quantity, work_date: date, *,
                        actor_id: UUID, source_key: str | None = None) -> TeamProduction:
    key = source_key or f"manual:{uuid4()}"
    row, created = _idempotent(TeamProduction, key, lambda: TeamProduction.objects.create(
        org_unit_id=org_unit_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
        work_date=work_date, source_key=key), "logged", "team_production")
    if created:
        audit.record(actor_id, "production.team_production.logged", entity="team_production", entity_id=str(row.id))
    return row


def delete_team_production(entry_id: UUID, *, actor_id: UUID) -> None:
    row = TeamProduction.objects.filter(id=entry_id).first()
    if row is None:
        raise ProductionError("team production entry not found", 404)
    row.delete()
    audit.record(actor_id, "production.team_production.deleted", entity="team_production", entity_id=str(entry_id))


def log_team_rejection(org_unit_id: UUID, operation_code: str, quantity, work_date: date, reason: str = "", *,
                       actor_id: UUID, source_key: str | None = None) -> TeamRejection:
    key = source_key or f"manual:{uuid4()}"
    row, created = _idempotent(TeamRejection, key, lambda: TeamRejection.objects.create(
        org_unit_id=org_unit_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
        work_date=work_date, reason=reason, source_key=key), "logged", "team_rejection")
    if created:
        audit.record(actor_id, "production.team_rejection.logged", entity="team_rejection", entity_id=str(row.id))
    return row


def delete_team_rejection(rejection_id: UUID, *, actor_id: UUID) -> None:
    row = TeamRejection.objects.filter(id=rejection_id).first()
    if row is None:
        raise ProductionError("team rejection not found", 404)
    row.delete()
    audit.record(actor_id, "production.team_rejection.deleted", entity="team_rejection", entity_id=str(rejection_id))


def log_rejection(employee_id: UUID, operation_code: str, quantity, work_date: date, reason: str = "", *,
                  actor_id: UUID, source_key: str | None = None) -> Rejection:
    key = source_key or f"manual:{uuid4()}"
    row, created = _idempotent(Rejection, key, lambda: Rejection.objects.create(
        employee_id=employee_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
        work_date=work_date, reason=reason, source_key=key), "logged", "rejection")
    if created:
        audit.record(actor_id, "production.rejection.logged", entity="rejection", entity_id=str(row.id))
    return row


def delete_rejection(rejection_id: UUID, *, actor_id: UUID) -> None:
    row = Rejection.objects.filter(id=rejection_id).first()
    if row is None:
        raise ProductionError("rejection not found", 404)
    row.delete()
    audit.record(actor_id, "production.rejection.deleted", entity="rejection", entity_id=str(rejection_id))


def log_worked_hours(employee_id: UUID, work_date: date, hours, overtime_hours=0, idle_hours=0, *,
                     actor_id: UUID, source_key: str | None = None) -> WorkedHours:
    key = source_key or f"manual:{uuid4()}"
    row, created = _idempotent(WorkedHours, key, lambda: WorkedHours.objects.create(
        employee_id=employee_id, work_date=work_date, hours=Decimal(str(hours)),
        overtime_hours=Decimal(str(overtime_hours)), idle_hours=Decimal(str(idle_hours)), source_key=key),
        "logged", "worked_hours")
    if created:
        audit.record(actor_id, "production.worked_hours.logged", entity="worked_hours", entity_id=str(row.id))
    return row


def delete_worked_hours(entry_id: UUID, *, actor_id: UUID) -> None:
    entry = WorkedHours.objects.filter(id=entry_id).first()
    if entry is None:
        raise ProductionError("worked-hours entry not found", 404)
    entry.delete()
    audit.record(actor_id, "production.worked_hours.deleted", entity="worked_hours", entity_id=str(entry_id))

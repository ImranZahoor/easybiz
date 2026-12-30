from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

from django.db import IntegrityError

from easybiz.core.audit import service as audit
from easybiz.modules.piecework import queries
from easybiz.modules.piecework.errors import PieceworkError
from easybiz.modules.piecework.models import (
    Operation,
    ProductionEntry,
    Rejection,
    Team,
    TeamMember,
    TeamProduction,
    WorkedHours,
)


def create_operation(code: str, name: str, rate, effective_from: date, unit: str = "piece",
                     pieces_per_unit=1, *, actor_id: UUID) -> Operation:
    """Create an operation rate version. (code, effective_from) is unique — a same-date dupe is 409."""
    if Operation.objects.filter(code=code, effective_from=effective_from).exists():
        raise PieceworkError(f"operation {code!r} already has a rate effective {effective_from}", 409)
    try:
        op = Operation.objects.create(code=code, name=name, rate=Decimal(str(rate)), effective_from=effective_from,
                                      unit=unit, pieces_per_unit=Decimal(str(pieces_per_unit)))
    except IntegrityError:  # concurrent insert of the same (code, effective_from)
        raise PieceworkError(f"operation {code!r} already has a rate effective {effective_from}", 409)
    audit.record(actor_id, "piecework.operation.created", entity="operation", entity_id=str(op.id))
    return op


def update_operation(operation_id: UUID, changes: dict, *, actor_id: UUID) -> Operation:
    """Edit an operation version. `code` is immutable (keyed by value in production + payroll); a new
    rate as of a date is a new row via create_operation, not an edit."""
    op = queries.get_operation(operation_id)
    if op is None:
        raise PieceworkError("operation not found", 404)
    if "code" in changes and changes["code"] != op.code:
        raise PieceworkError("operation code cannot be changed; add a new operation", 422)
    fields = []
    for field in ("name", "is_active", "unit"):
        if field in changes:
            setattr(op, field, changes[field])
            fields.append(field)
    if "rate" in changes:
        op.rate = Decimal(str(changes["rate"]))
        fields.append("rate")
    if "pieces_per_unit" in changes:
        op.pieces_per_unit = Decimal(str(changes["pieces_per_unit"]))
        fields.append("pieces_per_unit")
    if fields:
        op.save(update_fields=fields)
    audit.record(actor_id, "piecework.operation.updated", entity="operation", entity_id=str(op.id))
    return op


def log_production(employee_id: UUID, operation_code: str, quantity, work_date: date, *,
                   actor_id: UUID, source_key: str | None = None) -> ProductionEntry:
    """Log a production entry. `source_key` makes ingest idempotent — a replayed key is returned, not
    duplicated. Manual entries get a generated key."""
    key = source_key or f"manual:{uuid4()}"
    existing = ProductionEntry.objects.filter(source_key=key).first()
    if existing is not None:
        return existing  # idempotent
    try:
        entry = ProductionEntry.objects.create(
            employee_id=employee_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
            work_date=work_date, source_key=key)
    except IntegrityError:  # concurrent replay of the same source_key — return the winning row
        return ProductionEntry.objects.get(source_key=key)
    audit.record(actor_id, "piecework.production.logged", entity="production_entry", entity_id=str(entry.id))
    return entry


def delete_production(entry_id: UUID, *, actor_id: UUID) -> None:
    entry = ProductionEntry.objects.filter(id=entry_id).first()
    if entry is None:
        raise PieceworkError("production entry not found", 404)
    entry.delete()
    audit.record(actor_id, "piecework.production.deleted", entity="production_entry", entity_id=str(entry_id))


def log_worked_hours(employee_id: UUID, work_date: date, hours, overtime_hours=0, idle_hours=0, *,
                     actor_id: UUID, source_key: str | None = None) -> WorkedHours:
    """Log a worker's hours for a day. Idempotent via `source_key` (replay returns the existing row)."""
    key = source_key or f"manual:{uuid4()}"
    existing = WorkedHours.objects.filter(source_key=key).first()
    if existing is not None:
        return existing
    try:
        entry = WorkedHours.objects.create(
            employee_id=employee_id, work_date=work_date, hours=Decimal(str(hours)),
            overtime_hours=Decimal(str(overtime_hours)), idle_hours=Decimal(str(idle_hours)), source_key=key)
    except IntegrityError:  # concurrent replay of the same source_key — return the winning row
        return WorkedHours.objects.get(source_key=key)
    audit.record(actor_id, "piecework.worked_hours.logged", entity="worked_hours", entity_id=str(entry.id))
    return entry


def delete_worked_hours(entry_id: UUID, *, actor_id: UUID) -> None:
    entry = WorkedHours.objects.filter(id=entry_id).first()
    if entry is None:
        raise PieceworkError("worked-hours entry not found", 404)
    entry.delete()
    audit.record(actor_id, "piecework.worked_hours.deleted", entity="worked_hours", entity_id=str(entry_id))


def log_rejection(employee_id: UUID, operation_code: str, quantity, work_date: date, reason: str = "", *,
                  actor_id: UUID, source_key: str | None = None) -> Rejection:
    """Log rejected pieces for a worker + operation on a production day. Idempotent via `source_key`."""
    key = source_key or f"manual:{uuid4()}"
    existing = Rejection.objects.filter(source_key=key).first()
    if existing is not None:
        return existing
    try:
        row = Rejection.objects.create(
            employee_id=employee_id, operation_code=operation_code, quantity=Decimal(str(quantity)),
            work_date=work_date, reason=reason, source_key=key)
    except IntegrityError:  # concurrent replay of the same source_key — return the winning row
        return Rejection.objects.get(source_key=key)
    audit.record(actor_id, "piecework.rejection.logged", entity="rejection", entity_id=str(row.id))
    return row


def delete_rejection(rejection_id: UUID, *, actor_id: UUID) -> None:
    """Un-reject (e.g. reworked and passed) by removing the rejection."""
    row = Rejection.objects.filter(id=rejection_id).first()
    if row is None:
        raise PieceworkError("rejection not found", 404)
    row.delete()
    audit.record(actor_id, "piecework.rejection.deleted", entity="rejection", entity_id=str(rejection_id))


def create_team(code: str, name: str, allocation_method: str = Team.EQUAL, *, actor_id: UUID) -> Team:
    if Team.objects.filter(code=code).exists():
        raise PieceworkError(f"team {code!r} already exists", 409)
    try:
        team = Team.objects.create(code=code, name=name, allocation_method=allocation_method)
    except IntegrityError:  # concurrent create of the same code
        raise PieceworkError(f"team {code!r} already exists", 409)
    audit.record(actor_id, "piecework.team.created", entity="team", entity_id=str(team.id))
    return team


def update_team(team_id: UUID, changes: dict, *, actor_id: UUID) -> Team:
    """Edit a team; `code` is immutable (keyed by value in team production + membership)."""
    team = Team.objects.filter(id=team_id).first()
    if team is None:
        raise PieceworkError("team not found", 404)
    if "code" in changes and changes["code"] != team.code:
        raise PieceworkError("team code cannot be changed", 422)
    fields = []
    for field in ("name", "allocation_method", "is_active"):
        if field in changes:
            setattr(team, field, changes[field])
            fields.append(field)
    if fields:
        team.save(update_fields=fields)
    audit.record(actor_id, "piecework.team.updated", entity="team", entity_id=str(team.id))
    return team


def add_team_member(team_id: UUID, employee_id: UUID, effective_from: date, *, actor_id: UUID) -> TeamMember:
    team = Team.objects.filter(id=team_id).first()
    if team is None:
        raise PieceworkError("team not found", 404)
    member = TeamMember.objects.create(team=team, employee_id=employee_id, effective_from=effective_from)
    audit.record(actor_id, "piecework.team.member_added", entity="team_member", entity_id=str(member.id))
    return member


def end_team_member(member_id: UUID, effective_to: date, *, actor_id: UUID) -> TeamMember:
    member = TeamMember.objects.filter(id=member_id).first()
    if member is None:
        raise PieceworkError("team member not found", 404)
    if effective_to < member.effective_from:
        raise PieceworkError("end date cannot precede the member's start date", 422)
    member.effective_to = effective_to
    member.save(update_fields=["effective_to"])
    audit.record(actor_id, "piecework.team.member_ended", entity="team_member", entity_id=str(member.id))
    return member


def log_team_production(team_id: UUID, operation_code: str, quantity, work_date: date, *,
                        actor_id: UUID, source_key: str | None = None) -> TeamProduction:
    """Log a team's collective production. Idempotent via `source_key`."""
    team = Team.objects.filter(id=team_id).first()
    if team is None:
        raise PieceworkError("team not found", 404)
    key = source_key or f"manual:{uuid4()}"
    existing = TeamProduction.objects.filter(source_key=key).first()
    if existing is not None:
        return existing
    try:
        row = TeamProduction.objects.create(
            team=team, operation_code=operation_code, quantity=Decimal(str(quantity)), work_date=work_date, source_key=key)
    except IntegrityError:  # concurrent replay of the same source_key
        return TeamProduction.objects.get(source_key=key)
    audit.record(actor_id, "piecework.team_production.logged", entity="team_production", entity_id=str(row.id))
    return row


def delete_team_production(entry_id: UUID, *, actor_id: UUID) -> None:
    row = TeamProduction.objects.filter(id=entry_id).first()
    if row is None:
        raise PieceworkError("team production entry not found", 404)
    row.delete()
    audit.record(actor_id, "piecework.team_production.deleted", entity="team_production", entity_id=str(entry_id))

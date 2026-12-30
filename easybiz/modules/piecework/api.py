from uuid import UUID

from ninja import Query, Router
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.modules.piecework import commands, queries
from easybiz.modules.piecework.types import (
    OperationIn,
    OperationOut,
    OperationPatch,
    ProductionIn,
    ProductionOut,
    RejectionIn,
    RejectionOut,
    PieceTeamIn,
    PieceTeamMemberEnd,
    PieceTeamMemberIn,
    PieceTeamMemberOut,
    PieceTeamOut,
    PieceTeamPatch,
    PieceTeamProductionIn,
    PieceTeamProductionOut,
    WorkedHoursIn,
    WorkedHoursOut,
)

router = Router()


@router.get("/operations", auth=perm("piecework.production.read"), response=list[OperationOut])
def list_operations(request):
    """Every operation rate version (newest-effective first per code)."""
    return [OperationOut.of(o) for o in queries.list_operations()]


@router.post("/operations", auth=perm("piecework.operation.manage"), response={201: OperationOut})
def create_operation(request, data: OperationIn):
    """Add an operation rate version; (code, effective_from) must be unique (409)."""
    op = commands.create_operation(data.code, data.name, data.rate, data.effective_from,
                                   data.unit, data.pieces_per_unit, actor_id=request.auth.id)
    return Status(201, OperationOut.of(op))


@router.patch("/operations/{operation_id}", auth=perm("piecework.operation.manage"), response=OperationOut)
def update_operation(request, operation_id: UUID, data: OperationPatch):
    """Edit an operation version; `code` is immutable (422)."""
    changes = data.model_dump(exclude_unset=True)
    return OperationOut.of(commands.update_operation(operation_id, changes, actor_id=request.auth.id))


@router.get("/production", auth=perm("piecework.production.read"), response=list[ProductionOut])
def list_production(request, employee_id: UUID | None = Query(None)):
    """Production entries, optionally filtered by employee."""
    return [ProductionOut.of(e) for e in queries.list_production(employee_id)]


@router.post("/production", auth=perm("piecework.production.manage"), response={201: ProductionOut})
def log_production(request, data: ProductionIn):
    """Log a production entry (employee x operation x qty x date). A repeated `source_key` returns the
    existing row, so a double-submit or ingest retry never duplicates (and never double-pays)."""
    entry = commands.log_production(
        UUID(data.employee_id), data.operation_code, data.quantity, data.work_date,
        actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, ProductionOut.of(entry))


@router.delete("/production/{entry_id}", auth=perm("piecework.production.manage"), response={204: None})
def delete_production(request, entry_id: UUID):
    commands.delete_production(entry_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/worked-hours", auth=perm("piecework.production.read"), response=list[WorkedHoursOut])
def list_worked_hours(request, employee_id: UUID | None = Query(None)):
    """Worked-hours entries, optionally filtered by employee."""
    return [WorkedHoursOut.of(e) for e in queries.list_worked_hours(employee_id)]


@router.post("/worked-hours", auth=perm("piecework.production.manage"), response={201: WorkedHoursOut})
def log_worked_hours(request, data: WorkedHoursIn):
    """Log a worker's hours for a day. A repeated `source_key` returns the existing row (no duplicate)."""
    entry = commands.log_worked_hours(
        UUID(data.employee_id), data.work_date, data.hours, data.overtime_hours, data.idle_hours,
        actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, WorkedHoursOut.of(entry))


@router.delete("/worked-hours/{entry_id}", auth=perm("piecework.production.manage"), response={204: None})
def delete_worked_hours(request, entry_id: UUID):
    commands.delete_worked_hours(entry_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/rejections", auth=perm("piecework.production.read"), response=list[RejectionOut])
def list_rejections(request, employee_id: UUID | None = Query(None)):
    """Rejected-piece entries, optionally filtered by employee."""
    return [RejectionOut.of(e) for e in queries.list_rejections(employee_id)]


@router.post("/rejections", auth=perm("piecework.production.manage"), response={201: RejectionOut})
def log_rejection(request, data: RejectionIn):
    """Log rejected pieces (netted out of piece pay). A repeated `source_key` returns the existing row."""
    row = commands.log_rejection(
        UUID(data.employee_id), data.operation_code, data.quantity, data.work_date, data.reason,
        actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, RejectionOut.of(row))


@router.delete("/rejections/{rejection_id}", auth=perm("piecework.production.manage"), response={204: None})
def delete_rejection(request, rejection_id: UUID):
    commands.delete_rejection(rejection_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/teams", auth=perm("piecework.production.read"), response=list[PieceTeamOut])
def list_teams(request):
    """Every team with its members."""
    return [PieceTeamOut.of(t) for t in queries.list_teams()]


@router.post("/teams", auth=perm("piecework.operation.manage"), response={201: PieceTeamOut})
def create_team(request, data: PieceTeamIn):
    """Create a team; `code` must be unique (409)."""
    team = commands.create_team(data.code, data.name, data.allocation_method, actor_id=request.auth.id)
    return Status(201, PieceTeamOut.of(team))


@router.patch("/teams/{team_id}", auth=perm("piecework.operation.manage"), response=PieceTeamOut)
def update_team(request, team_id: UUID, data: PieceTeamPatch):
    """Edit a team; `code` is immutable."""
    changes = data.model_dump(exclude_unset=True)
    return PieceTeamOut.of(commands.update_team(team_id, changes, actor_id=request.auth.id))


@router.post("/teams/{team_id}/members", auth=perm("piecework.operation.manage"), response={201: PieceTeamMemberOut})
def add_team_member(request, team_id: UUID, data: PieceTeamMemberIn):
    member = commands.add_team_member(team_id, UUID(data.employee_id), data.effective_from, actor_id=request.auth.id)
    return Status(201, PieceTeamMemberOut.of(member))


@router.patch("/teams/members/{member_id}", auth=perm("piecework.operation.manage"), response=PieceTeamMemberOut)
def end_team_member(request, member_id: UUID, data: PieceTeamMemberEnd):
    """End a membership on a date (effective-dated leave; keeps history)."""
    return PieceTeamMemberOut.of(commands.end_team_member(member_id, data.effective_to, actor_id=request.auth.id))


@router.get("/team-production", auth=perm("piecework.production.read"), response=list[PieceTeamProductionOut])
def list_team_production(request, team_id: UUID | None = Query(None)):
    return [PieceTeamProductionOut.of(e) for e in queries.list_team_production(team_id)]


@router.post("/team-production", auth=perm("piecework.production.manage"), response={201: PieceTeamProductionOut})
def log_team_production(request, data: PieceTeamProductionIn):
    """Log a team's collective production. A repeated `source_key` returns the existing row."""
    row = commands.log_team_production(
        UUID(data.team_id), data.operation_code, data.quantity, data.work_date,
        actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, PieceTeamProductionOut.of(row))


@router.delete("/team-production/{entry_id}", auth=perm("piecework.production.manage"), response={204: None})
def delete_team_production(request, entry_id: UUID):
    commands.delete_team_production(entry_id, actor_id=request.auth.id)
    return Status(204, None)

from uuid import UUID

from ninja import Query, Router
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.modules.production import commands, queries
from easybiz.modules.production.types import (
    OperationIn,
    OperationOut,
    OperationPatch,
    ProductionIn,
    ProductionOut,
    RejectionIn,
    RejectionOut,
    TeamProductionIn,
    TeamProductionOut,
    TeamRejectionIn,
    TeamRejectionOut,
    WorkedHoursIn,
    WorkedHoursOut,
)

router = Router()


@router.get("/operations", auth=perm("production.read"), response=list[OperationOut])
def list_operations(request):
    return [OperationOut.of(o) for o in queries.list_operations()]


@router.post("/operations", auth=perm("production.operation.manage"), response={201: OperationOut})
def create_operation(request, data: OperationIn):
    op = commands.create_operation(data.code, data.name, data.unit, data.pieces_per_unit, actor_id=request.auth.id)
    return Status(201, OperationOut.of(op))


@router.patch("/operations/{operation_id}", auth=perm("production.operation.manage"), response=OperationOut)
def update_operation(request, operation_id: UUID, data: OperationPatch):
    return OperationOut.of(commands.update_operation(operation_id, data.model_dump(exclude_unset=True), actor_id=request.auth.id))


@router.get("/entries", auth=perm("production.read"), response=list[ProductionOut])
def list_production(request, employee_id: UUID | None = Query(None)):
    return [ProductionOut.of(e) for e in queries.list_production(employee_id)]


@router.post("/entries", auth=perm("production.manage"), response={201: ProductionOut})
def log_production(request, data: ProductionIn):
    entry = commands.log_production(UUID(data.employee_id), data.operation_code, data.quantity, data.work_date,
                                    actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, ProductionOut.of(entry))


@router.delete("/entries/{entry_id}", auth=perm("production.manage"), response={204: None})
def delete_production(request, entry_id: UUID):
    commands.delete_production(entry_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/team-production", auth=perm("production.read"), response=list[TeamProductionOut])
def list_team_production(request, org_unit_id: UUID | None = Query(None)):
    return [TeamProductionOut.of(e) for e in queries.list_team_production(org_unit_id)]


@router.post("/team-production", auth=perm("production.manage"), response={201: TeamProductionOut})
def log_team_production(request, data: TeamProductionIn):
    row = commands.log_team_production(UUID(data.org_unit_id), data.operation_code, data.quantity, data.work_date,
                                       actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, TeamProductionOut.of(row))


@router.delete("/team-production/{entry_id}", auth=perm("production.manage"), response={204: None})
def delete_team_production(request, entry_id: UUID):
    commands.delete_team_production(entry_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/team-rejections", auth=perm("production.read"), response=list[TeamRejectionOut])
def list_team_rejections(request, org_unit_id: UUID | None = Query(None)):
    return [TeamRejectionOut.of(e) for e in queries.list_team_rejections(org_unit_id)]


@router.post("/team-rejections", auth=perm("production.manage"), response={201: TeamRejectionOut})
def log_team_rejection(request, data: TeamRejectionIn):
    row = commands.log_team_rejection(UUID(data.org_unit_id), data.operation_code, data.quantity, data.work_date, data.reason,
                                      actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, TeamRejectionOut.of(row))


@router.delete("/team-rejections/{rejection_id}", auth=perm("production.manage"), response={204: None})
def delete_team_rejection(request, rejection_id: UUID):
    commands.delete_team_rejection(rejection_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/rejections", auth=perm("production.read"), response=list[RejectionOut])
def list_rejections(request, employee_id: UUID | None = Query(None)):
    return [RejectionOut.of(e) for e in queries.list_rejections(employee_id)]


@router.post("/rejections", auth=perm("production.manage"), response={201: RejectionOut})
def log_rejection(request, data: RejectionIn):
    row = commands.log_rejection(UUID(data.employee_id), data.operation_code, data.quantity, data.work_date, data.reason,
                                 actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, RejectionOut.of(row))


@router.delete("/rejections/{rejection_id}", auth=perm("production.manage"), response={204: None})
def delete_rejection(request, rejection_id: UUID):
    commands.delete_rejection(rejection_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/worked-hours", auth=perm("production.read"), response=list[WorkedHoursOut])
def list_worked_hours(request, employee_id: UUID | None = Query(None)):
    return [WorkedHoursOut.of(e) for e in queries.list_worked_hours(employee_id)]


@router.post("/worked-hours", auth=perm("production.manage"), response={201: WorkedHoursOut})
def log_worked_hours(request, data: WorkedHoursIn):
    entry = commands.log_worked_hours(UUID(data.employee_id), data.work_date, data.hours, data.overtime_hours,
                                      data.idle_hours, actor_id=request.auth.id, source_key=data.source_key)
    return Status(201, WorkedHoursOut.of(entry))


@router.delete("/worked-hours/{entry_id}", auth=perm("production.manage"), response={204: None})
def delete_worked_hours(request, entry_id: UUID):
    commands.delete_worked_hours(entry_id, actor_id=request.auth.id)
    return Status(204, None)

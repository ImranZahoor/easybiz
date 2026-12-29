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
)

router = Router()


@router.get("/operations", auth=perm("piecework.production.read"), response=list[OperationOut])
def list_operations(request):
    """Every operation rate version (newest-effective first per code)."""
    return [OperationOut.of(o) for o in queries.list_operations()]


@router.post("/operations", auth=perm("piecework.operation.manage"), response={201: OperationOut})
def create_operation(request, data: OperationIn):
    """Add an operation rate version; (code, effective_from) must be unique (409)."""
    op = commands.create_operation(data.code, data.name, data.rate, data.effective_from, actor_id=request.auth.id)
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

from uuid import UUID

from ninja import Router
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.types import PositionIn, PositionOut, PositionPatch

router = Router()


@router.get("/positions", auth=perm("hr.employee.read"), response=list[PositionOut])
def list_positions(request):
    """Every position, ordered by title."""
    return [PositionOut.of(p) for p in queries.list_positions()]


@router.post("/positions", auth=perm("hr.position.manage"), response={201: PositionOut})
def create_position(request, data: PositionIn):
    """Create a position; `code`, if given, must be unique (409)."""
    position = commands.create_position(actor_id=request.auth.id, **data.model_dump())
    return Status(201, PositionOut.of(position))


@router.patch("/positions/{position_id}", auth=perm("hr.position.manage"), response=PositionOut)
def update_position(request, position_id: UUID, data: PositionPatch):
    """Edit a position; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    position = commands.update_position(position_id, changes, request.auth.id)
    return PositionOut.of(position)

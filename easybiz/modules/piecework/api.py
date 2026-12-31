from uuid import UUID

from ninja import Router
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.modules.piecework import commands, queries
from easybiz.modules.piecework.types import LineSplitIn, LineSplitOut, RateIn, RateOut, RatePatch

router = Router()


@router.get("/rates", auth=perm("piecework.read"), response=list[RateOut])
def list_rates(request):
    """Every piece-rate version (newest-effective first per operation code)."""
    return [RateOut.of(r) for r in queries.list_rates()]


@router.post("/rates", auth=perm("piecework.rate.manage"), response={201: RateOut})
def create_rate(request, data: RateIn):
    """Add a rate version; (operation_code, effective_from) must be unique (409)."""
    row = commands.create_rate(data.operation_code, data.rate, data.effective_from, actor_id=request.auth.id)
    return Status(201, RateOut.of(row))


@router.patch("/rates/{rate_id}", auth=perm("piecework.rate.manage"), response=RateOut)
def update_rate(request, rate_id: UUID, data: RatePatch):
    return RateOut.of(commands.update_rate(rate_id, data.rate, actor_id=request.auth.id))


@router.get("/line-splits", auth=perm("piecework.read"), response=list[LineSplitOut])
def list_line_splits(request):
    return [LineSplitOut.of(s) for s in queries.list_line_splits()]


@router.post("/line-splits", auth=perm("piecework.rate.manage"), response=LineSplitOut)
def set_line_split(request, data: LineSplitIn):
    """Upsert a line's split rule (equal | hours_weighted)."""
    return LineSplitOut.of(commands.set_line_split(UUID(data.org_unit_id), data.allocation_method, actor_id=request.auth.id))

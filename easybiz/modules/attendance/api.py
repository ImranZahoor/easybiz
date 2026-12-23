from ninja import Router

from easybiz.core.api.security import perm
from easybiz.modules.attendance import commands, queries
from easybiz.modules.attendance.auth import device_auth
from easybiz.modules.attendance.types import PunchIn

router = Router()


@router.post("/punches", auth=device_auth, response=dict)
def ingest_punches(request, items: list[PunchIn]):
    """Device-authenticated normalized punch ingest (idempotent on source_key)."""
    device = queries.device(request.auth.device_id)
    created = commands.ingest_punches(device, items)
    return {"ingested": created}


@router.get("/days", auth=perm("attendance.day.read"), response=list[dict])
def list_days(request):
    """Daily attendance (stub until the read API lands — plan task 12)."""
    return []

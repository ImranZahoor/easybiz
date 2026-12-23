from ninja import Router

from easybiz.core.api.security import perm

router = Router()


@router.get("/days", auth=perm("attendance.day.read"), response=list[dict])
def list_days(request):
    """Daily attendance (stub until the resolver + read API land — plan tasks 8, 12)."""
    return []

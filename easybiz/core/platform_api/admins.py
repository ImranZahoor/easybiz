import logging

from django.conf import settings
from ninja import Router
from ninja.responses import Status

from easybiz.core.api.platform_security import platform_auth
from easybiz.core.notifications import service as notifications
from easybiz.core.platform_api import commands, queries
from easybiz.core.platform_api.types import (
    AdminCreatedOut,
    AdminIn,
    AdminOut,
    InviteOut,
    PlatformAuditOut,
)
from easybiz.core.users import invites

router = Router()
_logger = logging.getLogger(__name__)


@router.get("/admins", auth=platform_auth, response=list[AdminOut])
def list_admins(request):
    """Active platform admins."""
    return queries.list_admins()


@router.post("/admins", auth=platform_auth, response={201: AdminCreatedOut})
def add_admin(request, data: AdminIn):
    """Create a platform admin (by invite when no password) or promote an existing user."""
    admin, invite = commands.add_admin(request.auth, data)
    invite_out = None
    if invite is not None:
        raw, row = invite
        invite_out = InviteOut(
            url=invites.invite_url(raw, settings.EASYBIZ_PLATFORM_HOST),
            expires_at=row.expires_at.isoformat(),
        )
        try:
            notifications.send_system(data.email, "core.invite", {"url": invite_out.url, "target": "the platform"})
        except Exception:
            _logger.exception("operator invite email failed for %s", data.email)
    return Status(201, AdminCreatedOut(admin=admin, invite=invite_out))


@router.delete("/admins/{admin_id}", auth=platform_auth, response={204: None})
def remove_admin(request, admin_id: str):
    """Demote a platform admin; cannot remove yourself or the last admin."""
    commands.remove_admin(request.auth, admin_id)
    return Status(204, None)


@router.get("/audit", auth=platform_auth, response=list[PlatformAuditOut])
def list_audit(request, action: str | None = None, target: str | None = None, limit: int = 50):
    """The platform audit log, newest first (limit capped at 200)."""
    return queries.list_audit(action, target, limit)

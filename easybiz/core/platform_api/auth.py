from django.conf import settings
from django.http import HttpResponse
from ninja import Router
from ninja.errors import HttpError
from ninja.throttling import AnonRateThrottle

from easybiz.core.api.platform_security import encode_platform_token, platform_auth
from easybiz.core.api.types import AcceptInviteIn
from easybiz.core.platform_api import queries
from easybiz.core.platform_api.types import PlatformLoginIn, PlatformMeOut, PlatformTokenOut
from easybiz.core.users import invites

router = Router()


@router.post(
    "/auth/login",
    auth=None,
    response=PlatformTokenOut,
    throttle=[AnonRateThrottle(settings.EASYBIZ_PLATFORM_LOGIN_RATE)],
)
def login(request, data: PlatformLoginIn):
    """Exchange platform-admin credentials for a platform token (throttled per IP)."""
    user = queries.authenticate_platform(data.email, data.password)
    if user is None:
        raise HttpError(401, "Invalid credentials")
    return PlatformTokenOut(
        access_token=encode_platform_token(user.id),
        expires_in=settings.EASYBIZ_PLATFORM_JWT_TTL_SECONDS,
    )


@router.post(
    "/auth/accept-invite",
    auth=None,
    throttle=[AnonRateThrottle(settings.EASYBIZ_ACCEPT_INVITE_RATE)],
)
def accept_invite(request, data: AcceptInviteIn):
    """Redeem an invite token to set an operator's own platform password (public, throttled)."""
    invites.accept_invite(data.token, data.password)  # InviteError/WeakPassword -> handlers
    return HttpResponse(status=204)


@router.get("/me", auth=platform_auth, response=PlatformMeOut)
def me(request):
    """The platform admin's identity."""
    return PlatformMeOut(id=str(request.auth.id), email=request.auth.email)

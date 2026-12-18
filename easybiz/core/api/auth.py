from __future__ import annotations

import uuid
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from ninja import Router
from ninja.errors import HttpError
from ninja.throttling import AnonRateThrottle, AuthRateThrottle

from easybiz.core.api.security import authenticated, encode_tenant_token
from easybiz.core.api.types import (
    AcceptInviteIn,
    ChangePasswordIn,
    EmailVerifyIn,
    LoginIn,
    MeOut,
    PasswordForgotIn,
    PasswordResetIn,
    SessionOut,
    TokenOut,
)
from easybiz.core.audit import service as audit
from easybiz.core.iam import service as iam
from easybiz.core.users import email_verification, invites, password_reset, refresh
from easybiz.core.users import service as users

router = Router()

COOKIE_NAME = "refresh_token"
COOKIE_PATH = "/api/auth"


def _set_refresh_cookie(response: HttpResponse, raw: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        raw,
        max_age=settings.EASYBIZ_REFRESH_TTL_SECONDS,
        path=COOKIE_PATH,
        secure=not settings.DEBUG,
        httponly=True,
        samesite="Strict",
    )


def _clear_refresh_cookie(response: HttpResponse) -> None:
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH)


def _client_meta(request) -> tuple[str, str | None]:
    return request.META.get("HTTP_USER_AGENT", "")[:400], request.META.get("REMOTE_ADDR")


def _require_same_origin(request) -> None:
    """CSRF guard for cookie-authed POSTs: a tenant subdomain is same-*site* to its siblings, so
    SameSite=Strict alone does not stop a sibling-subdomain attacker — verify the Origin too."""
    origin = request.headers.get("Origin")
    if not origin:  # non-browser client: no auto-sent cookie, so no CSRF to guard against
        return
    host = urlparse(origin).hostname or ""
    # compare host, not the full origin: the CSRF threat is a different host (a sibling subdomain),
    # and ignoring scheme/port keeps this correct behind a TLS-terminating proxy (scheme == http)
    if host == request.get_host().split(":")[0] or origin in settings.CORS_ALLOWED_ORIGINS:
        return
    if settings.DEBUG and (host in ("localhost", "127.0.0.1") or host.endswith(".localhost")):
        return
    raise HttpError(403, "cross-origin request refused")


@router.post("/login", auth=None, response=TokenOut)
def login(request, data: LoginIn, response: HttpResponse):
    """Exchange tenant credentials for an access token; set the rotating refresh cookie."""
    user = users.authenticate(data.email, data.password, request.tenant)
    if user is None:
        raise HttpError(401, "Invalid credentials")
    agent, ip = _client_meta(request)
    raw, _ = refresh.issue(user, request.tenant, user_agent=agent, ip=ip)
    _set_refresh_cookie(response, raw)
    return TokenOut(
        access_token=encode_tenant_token(user.id, request.tenant.schema_name),
        expires_in=settings.EASYBIZ_JWT_TTL_SECONDS,
    )


@router.post(
    "/accept-invite",
    auth=None,
    throttle=[AnonRateThrottle(settings.EASYBIZ_ACCEPT_INVITE_RATE)],
)
def accept_invite(request, data: AcceptInviteIn):
    """Redeem an invite token to set the owner's own password (public, throttled)."""
    try:
        invites.accept_invite(data.token, data.password)  # InviteError -> 400 generic (handler)
    except users.WeakPassword as exc:
        raise HttpError(422, str(exc)) from exc
    return HttpResponse(status=204)


@router.post(
    "/password/forgot",
    auth=None,
    throttle=[AnonRateThrottle(settings.EASYBIZ_PASSWORD_RESET_RATE)],
)
def password_forgot(request, data: PasswordForgotIn):
    """Request a password reset. Always 204 (never reveals whether the email exists)."""
    password_reset.request_password_reset(data.email, request.tenant)
    return HttpResponse(status=204)


@router.post(
    "/password/reset",
    auth=None,
    throttle=[AnonRateThrottle(settings.EASYBIZ_PASSWORD_RESET_RATE)],
)
def password_reset_confirm(request, data: PasswordResetIn):
    """Set a new password from a reset token (ResetError -> 400 generic via handler)."""
    try:
        password_reset.accept_reset(data.token, data.new_password)
    except users.WeakPassword as exc:
        raise HttpError(422, str(exc)) from exc
    return HttpResponse(status=204)


@router.post(
    "/email/verify",
    auth=None,
    throttle=[AnonRateThrottle(settings.EASYBIZ_EMAIL_VERIFY_RATE)],
)
def email_verify(request, data: EmailVerifyIn):
    """Verify an email from a token (VerificationError -> 400 generic via handler)."""
    email_verification.accept_verification(data.token)
    return HttpResponse(status=204)


@router.post(
    "/email/resend",
    auth=authenticated,
    throttle=[AuthRateThrottle(settings.EASYBIZ_EMAIL_RESEND_RATE)],
)
def email_resend(request):
    """Resend the caller's email-verification link."""
    email_verification.request_verification(request.auth, request.tenant)
    return HttpResponse(status=204)


@router.post("/refresh", auth=None, response=TokenOut)
def refresh_token(request, response: HttpResponse):
    """Rotate the refresh cookie and return a fresh access token."""
    _require_same_origin(request)
    raw = request.COOKIES.get(COOKIE_NAME)
    if not raw:
        raise refresh.RefreshError("no refresh token")
    agent, ip = _client_meta(request)
    new_raw, row = refresh.rotate(raw, request.tenant, user_agent=agent, ip=ip)
    _set_refresh_cookie(response, new_raw)
    return TokenOut(
        access_token=encode_tenant_token(row.user_id, request.tenant.schema_name),
        expires_in=settings.EASYBIZ_JWT_TTL_SECONDS,
    )


@router.post("/logout", auth=None)
def logout(request, response: HttpResponse):
    """Revoke the current refresh family and clear the cookie (idempotent)."""
    _require_same_origin(request)
    raw = request.COOKIES.get(COOKIE_NAME)
    if raw:
        family = refresh.family_of(raw)
        if family is not None:
            refresh.revoke_family(family)
    _clear_refresh_cookie(response)
    return HttpResponse(status=204)


@router.post("/logout-all", auth=authenticated)
def logout_all(request, response: HttpResponse):
    """Revoke every refresh family for the caller and clear the cookie."""
    refresh.revoke_all(request.auth)
    _clear_refresh_cookie(response)
    return HttpResponse(status=204)


@router.post(
    "/change-password",
    auth=authenticated,
    throttle=[AuthRateThrottle(settings.EASYBIZ_CHANGE_PASSWORD_RATE)],
)
def change_password(request, data: ChangePasswordIn):
    """Change the caller's own password and revoke every other session (this one survives)."""
    _require_same_origin(request)
    user = request.auth
    if not user.check_password(data.current_password):
        raise HttpError(400, "current password is incorrect")
    if data.new_password == data.current_password:
        raise HttpError(422, "new password must differ from the current password")
    if len(data.new_password) < invites.MIN_PASSWORD_LEN:
        raise HttpError(
            422, f"a password of at least {invites.MIN_PASSWORD_LEN} characters is required"
        )
    raw = request.COOKIES.get(COOKIE_NAME)
    # No refresh cookie (pure access-token client) → current is None → every family is revoked,
    # the fail-safe direction (revoke all, not none).
    current = refresh.family_of(raw) if raw else None
    with transaction.atomic():
        user.set_password(data.new_password)
        user.save(update_fields=["password"])
        for row in refresh.active_sessions(user):
            if row.family != current:
                refresh.revoke_family_for_user(user, row.family)
        audit.record(user.id, "auth.password_changed", entity="user", entity_id=str(user.id))
    return HttpResponse(status=204)


@router.get("/sessions", auth=authenticated, response=list[SessionOut])
def sessions(request):
    """The caller's active sessions (one per refresh family), newest first."""
    raw = request.COOKIES.get(COOKIE_NAME)
    current = refresh.family_of(raw) if raw else None
    return [
        SessionOut(
            family=str(row.family),
            user_agent=row.user_agent,
            ip=row.ip,
            created_at=row.created_at.isoformat(),
            current=(row.family == current),
        )
        for row in refresh.active_sessions(request.auth)
    ]


@router.delete("/sessions/{family}", auth=authenticated)
def delete_session(request, family: str):
    """Revoke one of the caller's refresh families."""
    try:
        fam = uuid.UUID(family)
    except ValueError as exc:
        raise HttpError(404, "session not found") from exc  # a non-UUID id simply isn't a session
    if not refresh.revoke_family_for_user(request.auth, fam):
        raise HttpError(404, "session not found")
    return HttpResponse(status=204)


def _as_float(value) -> float | None:
    """A JSON attribute as float; None when unset or non-numeric — a malformed stored value can't 500 /me."""
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


@router.get("/me", auth=authenticated, response=MeOut)
def me(request):
    """The caller's identity, effective permissions, and menu."""
    user = request.auth
    perms = iam.permissions_for(user.id)
    return MeOut(
        id=str(user.id),
        email=user.email,
        name=user.name,
        roles=iam.user_role_names(user.id),
        approval_limit=_as_float(iam.subject_attrs(user.id).get("approval_limit")),
        permissions=sorted(perms),
        menu=iam.menu_for(request.tenant, perms),
        email_verified=user.email_verified_at is not None,
    )

from datetime import datetime, timedelta

from django.conf import settings
from django.test import Client

from easybiz.core.users.invites import mint_invite
from easybiz.core.users.models import User
from tests.test_platform_auth_api import _login, plat_delete, plat_get, plat_post


def _cleanup_users(request, *emails):
    request.addfinalizer(lambda: User.objects.filter(email__in=emails).delete())


def _accept(token, password):
    return Client().post(
        "/api/platform/auth/accept-invite",
        data={"token": token, "password": password},
        content_type="application/json",
        HTTP_HOST="localhost",
    )


def _token_from_invite_url(url):
    return url.split("token=", 1)[1]


def _invited_admin(email, ttl=None):
    """A passwordless platform admin plus a live raw invite token."""
    user = User.objects.create_user(email=email, is_platform_admin=True)
    raw, _ = mint_invite(user) if ttl is None else mint_invite(user, ttl=ttl)
    return user, raw


def test_add_admin_by_invite_no_password(admin, request):
    _, token = admin
    _cleanup_users(request, "invitee@platform.test")
    r = plat_post("/api/platform/admins", token, {"email": "invitee@platform.test"})
    assert r.status_code == 201
    body = r.json()
    assert body["admin"]["email"] == "invitee@platform.test"

    user = User.objects.get(email="invitee@platform.test")
    assert user.is_platform_admin is True
    assert user.has_usable_password() is False
    # No password yet: platform login is blocked until the invite is accepted (Task 2).
    assert _login("invitee@platform.test", "change-me-now").status_code == 401

    invite = body["invite"]
    assert invite["url"].startswith(f"https://{settings.EASYBIZ_PLATFORM_HOST}/accept-invite?token=")
    assert datetime.fromisoformat(invite["expires_at"]) > datetime.now().astimezone()


def test_add_admin_with_password_logs_in_immediately(admin, request):
    _, token = admin
    _cleanup_users(request, "pw@platform.test")
    # A short password is still rejected.
    assert (
        plat_post(
            "/api/platform/admins", token, {"email": "pw@platform.test", "password": "short"}
        ).status_code
        == 422
    )
    r = plat_post(
        "/api/platform/admins", token, {"email": "pw@platform.test", "password": "change-me-now"}
    )
    assert r.status_code == 201
    body = r.json()
    assert body["invite"] is None  # back-compat: password-create mints no invite
    assert User.objects.get(email="pw@platform.test").is_platform_admin is True
    assert _login("pw@platform.test", "change-me-now").status_code == 200


def test_promote_existing_passwordless_user_mints_invite(admin, request):
    _, token = admin
    _cleanup_users(request, "existing@platform.test")
    User.objects.create_user(email="existing@platform.test")  # no usable password
    r = plat_post("/api/platform/admins", token, {"email": "existing@platform.test"})
    assert r.status_code == 201
    assert r.json()["invite"] is not None  # had no way in, so an invite is minted
    user = User.objects.get(email="existing@platform.test")
    assert user.is_platform_admin is True
    assert user.has_usable_password() is False


def test_re_add_existing_admin_with_password_mints_no_invite(admin, request):
    _, token = admin
    _cleanup_users(request, "dup@platform.test")
    plat_post(
        "/api/platform/admins", token, {"email": "dup@platform.test", "password": "change-me-now"}
    )
    # Already a usable login: re-adding must not mint a reset-style invite.
    r = plat_post("/api/platform/admins", token, {"email": "dup@platform.test"})
    assert r.status_code == 201
    assert r.json()["invite"] is None


def test_invite_only_in_add_response_not_in_list(admin, request):
    _, token = admin
    _cleanup_users(request, "listed@platform.test")
    add = plat_post("/api/platform/admins", token, {"email": "listed@platform.test"}).json()
    assert add["invite"] is not None
    rows = plat_get("/api/platform/admins", token).json()
    listed = next(a for a in rows if a["email"] == "listed@platform.test")
    assert "invite" not in listed and "url" not in listed and "token" not in listed


def test_remove_admin_guards(admin, request):
    me, token = admin
    _cleanup_users(request, "b@platform.test")
    plat_post(
        "/api/platform/admins", token, {"email": "b@platform.test", "password": "change-me-now"}
    )
    b = User.objects.get(email="b@platform.test")

    assert plat_delete(f"/api/platform/admins/{me.id}", token).status_code == 409  # self
    assert (
        plat_delete("/api/platform/admins/00000000-0000-0000-0000-000000000000", token).status_code
        == 404
    )
    assert plat_delete(f"/api/platform/admins/{b.id}", token).status_code == 204
    assert User.objects.get(id=b.id).is_platform_admin is False  # demoted

    from easybiz.core.tenancy.models import PlatformAuditLog

    actions = set(PlatformAuditLog.objects.values_list("action", flat=True))
    assert {"admin.added", "admin.removed"} <= actions


def test_list_admins(admin, request):
    _, token = admin
    emails = [a["email"] for a in plat_get("/api/platform/admins", token).json()]
    assert "admin@platform.test" in emails


def test_accept_invite_enables_platform_login(admin, request):
    _, token = admin
    _cleanup_users(request, "newop@platform.test")
    invite = plat_post("/api/platform/admins", token, {"email": "newop@platform.test"}).json()[
        "invite"
    ]
    raw = _token_from_invite_url(invite["url"])
    # before accept: unusable password => platform login fails
    assert _login("newop@platform.test", "set-me-now-123").status_code == 401
    assert _accept(raw, "set-me-now-123").status_code == 204
    # after accept: the operator can log into the platform console
    assert _login("newop@platform.test", "set-me-now-123").status_code == 200


def test_accept_invite_is_public(admin):
    # reachable unauthenticated: a garbage token reaches the handler (400), not 401
    resp = _accept("garbage-token", "set-me-now-123")
    assert resp.status_code == 400
    assert resp.json()["code"] == "invite.invalid"


def test_accept_invite_used_token_is_generic(request):
    _cleanup_users(request, "usedop@platform.test")
    _, raw = _invited_admin("usedop@platform.test")
    assert _accept(raw, "set-me-now-123").status_code == 204
    resp = _accept(raw, "another-pw-456")
    assert resp.status_code == 400
    body = resp.json()
    assert body["code"] == "invite.invalid"
    assert "used" not in body["detail"].lower()  # does not reveal the token was already redeemed
    # no enumeration: the used-token reply is byte-identical to an unknown-token reply
    garbage = _accept("garbage-token", "another-pw-456").json()
    assert body["detail"] == garbage["detail"] and body["code"] == garbage["code"]


def test_accept_invite_expired_token(request):
    _cleanup_users(request, "expop@platform.test")
    _, raw = _invited_admin("expop@platform.test", ttl=timedelta(seconds=-1))
    resp = _accept(raw, "set-me-now-123")
    assert resp.status_code == 400
    assert resp.json()["code"] == "invite.invalid"


def test_accept_invite_weak_password(request):
    _cleanup_users(request, "weakop@platform.test")
    _, raw = _invited_admin("weakop@platform.test")
    assert _accept(raw, "short").status_code == 422

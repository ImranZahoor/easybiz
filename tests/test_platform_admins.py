from datetime import datetime

from django.conf import settings

from easybiz.core.users.models import User
from tests.test_platform_auth_api import _login, plat_delete, plat_get, plat_post


def _cleanup_users(request, *emails):
    request.addfinalizer(lambda: User.objects.filter(email__in=emails).delete())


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

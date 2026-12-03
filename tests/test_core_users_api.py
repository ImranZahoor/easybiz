from datetime import datetime

from django.db import connection
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.core.users.models import Membership, User
from tests.test_core_modules_api import _token
from tests.test_core_roles_write_api import _limited_token


def _create(token, email, password=None, roles=(), host="acme.localhost"):
    body = {"email": email, "roles": list(roles)}
    if password is not None:
        body["password"] = password
    return Client().post(
        "/api/core/users",
        data=body,
        content_type="application/json",
        HTTP_HOST=host,
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def _login(email, password, host="acme.localhost"):
    return Client().post(
        "/api/auth/login",
        data={"email": email, "password": password},
        content_type="application/json",
        HTTP_HOST=host,
    )


def test_create_user_and_list(synced, provision, request):
    request.addfinalizer(lambda: User.objects.filter(email="new@acme.test").delete())
    token = _token(provision)
    resp = _create(token, "new@acme.test", password="change-me-now", roles=["owner"])
    assert resp.status_code == 201
    emails = [
        u["email"]
        for u in Client()
        .get("/api/core/users", HTTP_HOST="acme.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")
        .json()
    ]
    assert "new@acme.test" in emails


def test_add_user_with_password_logs_in_immediately(synced, provision, request):
    # Back-compat: giving a password still creates a usable account, no invite minted.
    request.addfinalizer(lambda: User.objects.filter(email="pw@acme.test").delete())
    token = _token(provision)
    resp = _create(token, "pw@acme.test", password="longenough10", roles=[])
    assert resp.status_code == 201
    assert resp.json()["invite"] is None
    assert _login("pw@acme.test", "longenough10").status_code == 200


def test_add_user_by_invite_no_password(synced, provision, request):
    request.addfinalizer(lambda: User.objects.filter(email="invited@acme.test").delete())
    token = _token(provision)
    resp = _create(token, "invited@acme.test", roles=["owner"])
    assert resp.status_code == 201
    body = resp.json()
    assert body["user"]["roles"] == ["owner"]

    user = User.objects.get(email="invited@acme.test")
    assert user.has_usable_password() is False

    invite = body["invite"]
    assert invite is not None
    assert invite["url"].startswith("https://acme.localhost/accept-invite?token=")
    assert datetime.fromisoformat(invite["expires_at"]) > datetime.now().astimezone()

    # not usable yet
    assert _login("invited@acme.test", "whatever-pw-1").status_code == 401

    raw = invite["url"].split("token=", 1)[1]
    accept = Client().post(
        "/api/auth/accept-invite",
        data={"token": raw, "password": "set-me-now-123"},
        content_type="application/json",
        HTTP_HOST="acme.localhost",
    )
    assert accept.status_code == 204
    assert _login("invited@acme.test", "set-me-now-123").status_code == 200


def test_add_existing_usable_user_mints_no_invite(synced, provision, request):
    request.addfinalizer(lambda: User.objects.filter(email="shared@multi.test").delete())
    token = _token(provision, slug="acme")
    connection.set_schema_to_public()  # in-process HTTP left t_acme; provisioning needs public
    other = provision(slug="zenith")
    users.create_user("shared@multi.test", other, password="change-me-now")
    user = User.objects.get(email="shared@multi.test")

    resp = _create(token, "shared@multi.test", roles=[])
    assert resp.status_code == 201
    assert resp.json()["invite"] is None

    user.refresh_from_db()
    assert user.check_password("change-me-now")  # unchanged


def test_mint_invite_failure_leaves_no_orphan(synced, provision, request, monkeypatch):
    request.addfinalizer(lambda: User.objects.filter(email="boom@acme.test").delete())
    token = _token(provision)

    def boom(*a, **k):
        raise RuntimeError("mint failed")

    monkeypatch.setattr("easybiz.core.users.invites.mint_invite", boom)
    resp = _create(token, "boom@acme.test", roles=[])
    assert resp.status_code >= 500
    assert not User.objects.filter(email="boom@acme.test").exists()
    assert not Membership.objects.filter(user__email="boom@acme.test").exists()


def test_create_user_requires_permission(synced, provision):
    tenant = provision(slug="acme")
    limited = _limited_token(tenant, ["core.user.read"])
    assert _create(limited, "x@acme.test", roles=[]).status_code == 403


def test_unknown_role_rolls_back_user(synced, provision, request):
    request.addfinalizer(lambda: User.objects.filter(email="bad@acme.test").delete())
    token = _token(provision)
    resp = _create(token, "bad@acme.test", password="change-me-now", roles=["ghost"])
    assert resp.status_code == 422
    assert not User.objects.filter(email="bad@acme.test").exists()  # no dangling identity
    assert not Membership.objects.filter(user__email="bad@acme.test").exists()


def test_cannot_delete_self(synced, provision):
    token = _token(provision)
    owner = User.objects.get(email="owner@acme.test")
    resp = Client().delete(
        f"/api/core/users/{owner.id}",
        HTTP_HOST="acme.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )
    assert resp.status_code == 409


def test_delete_user_publishes_event(synced, provision, request):
    request.addfinalizer(lambda: User.objects.filter(email="temp@acme.test").delete())
    token = _token(provision)
    acme = Tenant.objects.get(slug="acme")
    member = users.create_user("temp@acme.test", acme, password="change-me-now")
    resp = Client().delete(
        f"/api/core/users/{member.id}",
        HTTP_HOST="acme.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )
    assert resp.status_code == 204
    with tenant_context(acme):
        assert OutboxEvent.objects.filter(
            name="core.membership.removed", payload__user_id=str(member.id)
        ).exists()

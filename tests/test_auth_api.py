from datetime import timedelta

from django.core.cache import cache
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.audit.models import AuditLog
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.users.invites import mint_invite
from easybiz.core.users.models import Membership, User


def _login(host, email, password):
    return Client().post(
        "/api/auth/login",
        data={"email": email, "password": password},
        content_type="application/json",
        HTTP_HOST=host,
    )


def _accept(host, token, password):
    return Client().post(
        "/api/auth/accept-invite",
        data={"token": token, "password": password},
        content_type="application/json",
        HTTP_HOST=host,
    )


def _invited_member(tenant, email, ttl=None):
    """A tenant member provisioned with an unusable password plus a live invite token."""
    user = User.objects.create_user(email=email)  # no password => unusable
    Membership.objects.create(user=user, tenant=tenant, is_active=True)
    raw, _ = mint_invite(user) if ttl is None else mint_invite(user, ttl=ttl)
    return user, raw


def test_login_and_me(synced, provision):
    provision(slug="acme")
    resp = _login("acme.localhost", "owner@acme.test", "change-me-now")
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    me = Client().get(
        "/api/auth/me", HTTP_HOST="acme.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )
    assert me.status_code == 200
    body = me.json()
    assert body["email"] == "owner@acme.test"
    assert "*" in body["permissions"]  # owner role


def test_me_includes_name_roles_and_approval_limit(synced, provision):
    tenant = provision(slug="profme", modules=())
    with tenant_context(tenant):
        iam.create_role(tenant, "auditor", ["core.audit.read"], "")
        iam.create_role(tenant, "biller", ["core.user.read"], "")
        user = users.create_user(
            "staff@profme.test", tenant, password="change-me-now", name="Staff Member"
        )
        iam.set_user_roles(user.id, ["biller", "auditor"])
        iam.set_user_attribute(user.id, "approval_limit", 8, actor_id=None)
        token = encode_tenant_token(user.id, tenant.schema_name)
    me = Client().get(
        "/api/auth/me", HTTP_HOST="profme.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )
    assert me.status_code == 200
    body = me.json()
    assert body["name"] == "Staff Member"
    assert body["roles"] == ["auditor", "biller"]
    assert body["approval_limit"] == 8.0


def test_me_defaults_for_unnamed_user_with_no_roles_or_attributes(synced, provision):
    tenant = provision(slug="profme2", modules=())
    with tenant_context(tenant):
        user = users.create_user("plain@profme2.test", tenant, password="change-me-now")
        token = encode_tenant_token(user.id, tenant.schema_name)
    me = Client().get(
        "/api/auth/me", HTTP_HOST="profme2.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )
    assert me.status_code == 200
    body = me.json()
    assert body["name"] == ""
    assert body["roles"] == []
    assert body["approval_limit"] is None


def test_me_tolerates_non_numeric_approval_limit(synced, provision):
    tenant = provision(slug="profme3", modules=())
    with tenant_context(tenant):
        user = users.create_user("odd@profme3.test", tenant, password="change-me-now")
        iam.set_user_attribute(user.id, "approval_limit", "unlimited", actor_id=None)
        token = encode_tenant_token(user.id, tenant.schema_name)
    me = Client().get(
        "/api/auth/me", HTTP_HOST="profme3.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )
    assert me.status_code == 200
    assert me.json()["approval_limit"] is None


def test_uniform_login_failure(synced, provision):
    provision(slug="acme")
    for email, pw in [("owner@acme.test", "wrong"), ("nobody@acme.test", "change-me-now")]:
        resp = _login("acme.localhost", email, pw)
        assert resp.status_code == 401
        assert resp.json()["detail"] == "Invalid credentials"


def test_token_rejected_by_other_tenant(synced, provision):
    provision(slug="acme")
    provision(slug="zenith")
    token = _login("acme.localhost", "owner@acme.test", "change-me-now").json()["access_token"]
    me = Client().get(
        "/api/auth/me", HTTP_HOST="zenith.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )
    assert me.status_code == 401


def test_tenant_api_absent_on_public_host(synced):
    # the public host serves urls_public (health only); /api/* is not mounted there
    assert Client().get("/api/auth/me", HTTP_HOST="localhost").status_code == 404


def test_docs_render_on_tenant_host(synced, provision):
    provision(slug="acme")
    assert Client().get("/api/docs", HTTP_HOST="acme.localhost").status_code == 200


def test_accept_invite_sets_password_and_enables_login(synced, provision):
    tenant = provision(slug="acme")
    _, raw = _invited_member(tenant, "invited@acme.test")
    # before accept: unusable password => login fails
    assert _login("acme.localhost", "invited@acme.test", "set-me-now-123").status_code == 401
    assert _accept("acme.localhost", raw, "set-me-now-123").status_code == 204
    # after accept: the owner can authenticate
    assert _login("acme.localhost", "invited@acme.test", "set-me-now-123").status_code == 200
    User.objects.filter(email="invited@acme.test").delete()


def test_accept_invite_is_public(synced, provision):
    provision(slug="acme")
    # reachable unauthenticated: a garbage token reaches the handler (400), not 401
    resp = _accept("acme.localhost", "garbage-token", "set-me-now-123")
    assert resp.status_code == 400
    assert resp.json()["code"] == "invite.invalid"


def test_accept_invite_used_token_is_generic(synced, provision):
    tenant = provision(slug="acme")
    _, raw = _invited_member(tenant, "used@acme.test")
    assert _accept("acme.localhost", raw, "set-me-now-123").status_code == 204
    resp = _accept("acme.localhost", raw, "another-pw-456")
    assert resp.status_code == 400
    body = resp.json()
    assert body["code"] == "invite.invalid"
    assert "used" not in body["detail"].lower()  # does not reveal the token was already redeemed
    # no enumeration: the used-token reply is identical to an unknown-token reply
    garbage = _accept("acme.localhost", "garbage-token", "another-pw-456").json()
    assert body["detail"] == garbage["detail"]
    User.objects.filter(email="used@acme.test").delete()


def test_accept_invite_expired_token(synced, provision):
    tenant = provision(slug="acme")
    _, raw = _invited_member(tenant, "exp@acme.test", ttl=timedelta(seconds=-1))
    resp = _accept("acme.localhost", raw, "set-me-now-123")
    assert resp.status_code == 400
    assert resp.json()["code"] == "invite.invalid"
    User.objects.filter(email="exp@acme.test").delete()


def test_accept_invite_weak_password(synced, provision):
    tenant = provision(slug="acme")
    _, raw = _invited_member(tenant, "weakpw@acme.test")
    assert _accept("acme.localhost", raw, "short").status_code == 422
    User.objects.filter(email="weakpw@acme.test").delete()


def _change_password(client, host, token, current, new):
    return client.post(
        "/api/auth/change-password",
        data={"current_password": current, "new_password": new},
        content_type="application/json",
        HTTP_HOST=host,
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def test_change_password_revokes_other_sessions_but_not_current(synced, provision):
    tenant = provision(slug="cp1")
    host = "cp1.localhost"
    # the current session: login with a client that keeps the refresh cookie
    client = Client()
    login = client.post(
        "/api/auth/login",
        data={"email": "owner@cp1.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    token = login.json()["access_token"]
    # a second, independent session (another device/tab) for the same user
    other = Client().post(
        "/api/auth/login",
        data={"email": "owner@cp1.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    assert other.status_code == 200

    resp = _change_password(client, host, token, "change-me-now", "brand-new-pw-123")
    assert resp.status_code == 204

    user = User.objects.get(email="owner@cp1.test")
    assert user.check_password("brand-new-pw-123")

    # current session's refresh cookie still works
    assert client.post("/api/auth/refresh", HTTP_HOST=host).status_code == 200
    # the other session's family was revoked
    other_replay = Client()
    other_replay.cookies["refresh_token"] = other.cookies["refresh_token"].value
    assert other_replay.post("/api/auth/refresh", HTTP_HOST=host).status_code == 401
    # a successful change is audited (no password material recorded)
    with tenant_context(tenant):
        row = AuditLog.objects.filter(
            action="auth.password_changed", entity_id=str(user.id)
        ).first()
        assert row is not None and row.before is None and row.after is None


def test_change_password_wrong_current_is_rejected_and_nothing_changes(synced, provision):
    tenant = provision(slug="cp2")
    host = "cp2.localhost"
    client = Client()
    login = client.post(
        "/api/auth/login",
        data={"email": "owner@cp2.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    token = login.json()["access_token"]
    other = Client().post(
        "/api/auth/login",
        data={"email": "owner@cp2.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    assert other.status_code == 200

    resp = _change_password(client, host, token, "totally-wrong-pw", "brand-new-pw-123")
    assert resp.status_code in (400, 401)

    user = User.objects.get(email="owner@cp2.test")
    assert user.check_password("change-me-now")  # unchanged
    assert not user.check_password("brand-new-pw-123")
    # no sessions revoked: both still refresh fine
    assert client.post("/api/auth/refresh", HTTP_HOST=host).status_code == 200
    other_refresh = Client()
    other_refresh.cookies["refresh_token"] = other.cookies["refresh_token"].value
    assert other_refresh.post("/api/auth/refresh", HTTP_HOST=host).status_code == 200
    # a failed attempt writes no audit row
    with tenant_context(tenant):
        assert not AuditLog.objects.filter(action="auth.password_changed").exists()


def test_change_password_same_as_current_is_field_error(synced, provision):
    provision(slug="cp3")
    host = "cp3.localhost"
    client = Client()
    login = client.post(
        "/api/auth/login",
        data={"email": "owner@cp3.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    token = login.json()["access_token"]
    resp = _change_password(client, host, token, "change-me-now", "change-me-now")
    assert resp.status_code == 422


def test_change_password_weak_new_password_is_rejected(synced, provision):
    provision(slug="cp4")
    host = "cp4.localhost"
    client = Client()
    login = client.post(
        "/api/auth/login",
        data={"email": "owner@cp4.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    token = login.json()["access_token"]
    resp = _change_password(client, host, token, "change-me-now", "short")
    assert resp.status_code == 422


def test_change_password_is_throttled(synced, provision):
    provision(slug="cp5")
    host = "cp5.localhost"
    client = Client()
    login = client.post(
        "/api/auth/login",
        data={"email": "owner@cp5.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=host,
    )
    token = login.json()["access_token"]
    cache.clear()  # throttle history lives in the default cache; start from a clean slate
    # the default rate is 5/m; wrong-current attempts still consume the allowance (checked pre-view)
    for _ in range(5):
        assert _change_password(client, host, token, "nope", "brand-new-pw-123").status_code == 400
    assert _change_password(client, host, token, "nope", "brand-new-pw-123").status_code == 429

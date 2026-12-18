from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users


def _owner(provision, slug):
    provision(slug=slug)
    return (
        Client()
        .post(
            "/api/auth/login",
            data={"email": f"owner@{slug}.test", "password": "change-me-now"},
            content_type="application/json",
            HTTP_HOST=f"{slug}.localhost",
        )
        .json()["access_token"]
    )


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _limited_token(tenant, perms):
    with tenant_context(tenant):
        role = iam.create_role(tenant, "limited", perms, "")
        u = users.create_user("limited@x.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        return encode_tenant_token(u.id, tenant.schema_name)


_DAILY = {
    "kind": "core.role_changed",
    "recipients": {"type": "all"},
    "frequency": "daily",
    "hour": 9,
}


def test_create_lists_update_delete(synced, provision):
    token = _owner(provision, "sa1")
    r = _req("post", "/api/core/notifications/schedules", token, "sa1", _DAILY)
    assert r.status_code == 201
    created = r.json()
    assert created["next_run_at"] is not None  # POST computes the initial run

    listing = _req("get", "/api/core/notifications/schedules", token, "sa1").json()
    assert len(listing) == 1 and listing[0]["id"] == created["id"]

    upd = _req(
        "put",
        f"/api/core/notifications/schedules/{created['id']}",
        token,
        "sa1",
        {**_DAILY, "hour": 10},
    )
    assert upd.status_code == 200 and upd.json()["hour"] == 10
    assert upd.json()["next_run_at"] != created["next_run_at"]

    assert _req("delete", f"/api/core/notifications/schedules/{created['id']}", token, "sa1").status_code == 204
    assert _req("get", "/api/core/notifications/schedules", token, "sa1").json() == []


def test_create_rejects_unknown_kind(synced, provision):
    token = _owner(provision, "sa2")
    r = _req("post", "/api/core/notifications/schedules", token, "sa2", {**_DAILY, "kind": "nope.kind"})
    assert r.status_code == 400


def test_create_rejects_role_recipient_without_role_name(synced, provision):
    token = _owner(provision, "sa4")
    r = _req(
        "post",
        "/api/core/notifications/schedules",
        token,
        "sa4",
        {**_DAILY, "recipients": {"type": "role"}},
    )
    assert r.status_code == 400


def test_schedules_require_permission(synced, provision):
    _owner(provision, "sa3")
    tenant = Tenant.objects.get(slug="sa3")
    tok = _limited_token(tenant, ["core.user.read"])
    assert _req("get", "/api/core/notifications/schedules", tok, "sa3").status_code == 403

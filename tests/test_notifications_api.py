from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.notifications.service import notify
from easybiz.core.users import service as users


def _user(tenant, email):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
    return u, encode_tenant_token(u.id, tenant.schema_name)


def _get(path, token, slug):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _post(path, token, slug):
    return Client().post(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_list_returns_only_callers(synced, provision):
    tenant = provision(slug="ntf1")
    u1, t1 = _user(tenant, "a@ntf1.test")
    u2, _ = _user(tenant, "b@ntf1.test")
    with tenant_context(tenant):
        notify([u1.id], "core.role_changed", {"role": "X"})
        notify([u2.id], "core.role_changed", {"role": "Y"})
    r = _get("/api/core/notifications", t1, "ntf1")
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) == 1 and items[0]["kind"] == "core.role_changed"


def test_read_marks_read(synced, provision):
    tenant = provision(slug="ntf2")
    u1, t1 = _user(tenant, "a@ntf2.test")
    with tenant_context(tenant):
        n = notify([u1.id], "core.role_changed", {"role": "X"})[0]
    r = _post(f"/api/core/notifications/{n.id}/read", t1, "ntf2")
    assert r.status_code == 200 and r.json()["read_at"] is not None


def test_read_others_notification_is_404(synced, provision):
    tenant = provision(slug="ntf3")
    u1, _ = _user(tenant, "a@ntf3.test")
    _, t2 = _user(tenant, "b@ntf3.test")
    with tenant_context(tenant):
        n = notify([u1.id], "core.role_changed", {"role": "X"})[0]
    r = _post(f"/api/core/notifications/{n.id}/read", t2, "ntf3")
    assert r.status_code == 404
    with tenant_context(tenant):
        n.refresh_from_db()
        assert n.read_at is None


def test_read_all(synced, provision):
    tenant = provision(slug="ntf4")
    u1, t1 = _user(tenant, "a@ntf4.test")
    with tenant_context(tenant):
        notify([u1.id], "core.role_changed", {"role": "X"})
        notify([u1.id], "core.role_changed", {"role": "Y"})
    r = _post("/api/core/notifications/read-all", t1, "ntf4")
    assert r.status_code == 200 and r.json()["updated"] == 2


def test_unread_count(synced, provision):
    tenant = provision(slug="ntf5")
    u1, t1 = _user(tenant, "a@ntf5.test")
    with tenant_context(tenant):
        notify([u1.id], "core.role_changed", {"role": "X"})
    assert _get("/api/core/notifications/unread-count", t1, "ntf5").json()["count"] == 1


def test_list_paginates(synced, provision):
    tenant = provision(slug="ntf6")
    u1, t1 = _user(tenant, "a@ntf6.test")
    with tenant_context(tenant):
        for i in range(3):
            notify([u1.id], "core.role_changed", {"role": str(i)})
    body = _get("/api/core/notifications?limit=2", t1, "ntf6").json()
    assert len(body["items"]) == 2 and body["next_cursor"]
    body2 = _get(f"/api/core/notifications?limit=2&cursor={body['next_cursor']}", t1, "ntf6").json()
    assert len(body2["items"]) == 1

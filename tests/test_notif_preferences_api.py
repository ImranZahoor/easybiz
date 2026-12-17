from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.users import service as users


def _user(tenant, email):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
    return u, encode_tenant_token(u.id, tenant.schema_name)


def _get(path, token, slug):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _put(path, token, slug, body):
    return Client().put(
        path,
        data=body,
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def test_preferences_roundtrip_and_isolation(synced, provision):
    tenant = provision(slug="np1")
    _ua, ta = _user(tenant, "a@np1.test")
    _ub, tb = _user(tenant, "b@np1.test")
    r = _put(
        "/api/core/notifications/preferences", ta, "np1", {"items": [{"kind": "*", "channels": ["in_app"]}]}
    )
    assert r.status_code == 200
    assert _get("/api/core/notifications/preferences", ta, "np1").json()["items"] == [
        {"kind": "*", "channels": ["in_app"], "cadence": "immediate"}
    ]
    assert _get("/api/core/notifications/preferences", tb, "np1").json()["items"] == []


def test_preferences_cadence_roundtrips(synced, provision):
    tenant = provision(slug="np3")
    _ua, ta = _user(tenant, "a@np3.test")
    r = _put(
        "/api/core/notifications/preferences",
        ta,
        "np3",
        {"items": [{"kind": "*", "channels": ["in_app"], "cadence": "daily"}]},
    )
    assert r.status_code == 200
    assert _get("/api/core/notifications/preferences", ta, "np3").json()["items"] == [
        {"kind": "*", "channels": ["in_app"], "cadence": "daily"}
    ]


def test_kinds_catalog_marks_digestable(synced, provision):
    tenant = provision(slug="np4")
    _u, t = _user(tenant, "a@np4.test")
    cat = _get("/api/core/notifications/kinds", t, "np4").json()
    role = next(k for k in cat["kinds"] if k["key"] == "core.role_changed")
    assert role["digestable"] is True


def test_kinds_catalog(synced, provision):
    tenant = provision(slug="np2")
    _u, t = _user(tenant, "a@np2.test")
    cat = _get("/api/core/notifications/kinds", t, "np2").json()
    role = next(k for k in cat["kinds"] if k["key"] == "core.role_changed")
    assert role["label"] == "Access changes"
    assert "in_app" in cat["available_channels"]

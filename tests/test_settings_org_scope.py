import uuid

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.org import service as org
from easybiz.core.settings import service as settings_service
from easybiz.core.tenancy.models import Tenant


def _owner_token(provision, slug):
    provision(slug=slug, modules=())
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


def _tree(tenant):
    """root -> child -> grandchild, plus a sibling of child, all under ``tenant``."""
    with tenant_context(tenant):
        root = org.create_unit("Root")
        child = org.create_unit("Child", parent_id=root.id)
        grandchild = org.create_unit("Grandchild", parent_id=child.id)
        sibling = org.create_unit("Sibling", parent_id=root.id)
    return root, child, grandchild, sibling


# --- service level -----------------------------------------------------------


def test_get_value_with_no_override_resolves_tenant_default(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        assert settings_service.get_value("core", "timezone", child.id) == "UTC"


def test_org_override_resolves_for_unit_and_descendants_but_not_sibling(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"timezone": "Europe/London"}, uuid.uuid4(), org_unit_id=child.id
        )
        assert settings_service.get_value("core", "timezone", child.id) == "Europe/London"
        assert settings_service.get_value("core", "timezone", grandchild.id) == "Europe/London"
        assert settings_service.get_value("core", "timezone", sibling.id) == "UTC"


def test_nearest_ancestor_override_wins(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"timezone": "Europe/London"}, uuid.uuid4(), org_unit_id=root.id
        )
        settings_service.put_settings(
            "core", {"timezone": "Asia/Tokyo"}, uuid.uuid4(), org_unit_id=child.id
        )
        # grandchild inherits the nearer (child) override, not the farther root one
        assert settings_service.get_value("core", "timezone", grandchild.id) == "Asia/Tokyo"
        assert settings_service.get_value("core", "timezone", child.id) == "Asia/Tokyo"
        # sibling only sees the root override
        assert settings_service.get_value("core", "timezone", sibling.id) == "Europe/London"


def test_put_settings_at_org_scope_does_not_change_tenant_value(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"timezone": "Europe/London"}, uuid.uuid4(), org_unit_id=child.id
        )
        assert settings_service.get_value("core", "timezone") == "UTC"
        assert settings_service.get_settings("core")["values"]["timezone"] == "UTC"


def test_get_settings_for_a_unit_merges_defaults_tenant_and_org_overrides(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings("core", {"locale": "fr"}, uuid.uuid4())  # tenant default
        settings_service.put_settings(
            "core", {"timezone": "Europe/London"}, uuid.uuid4(), org_unit_id=child.id
        )
        result = settings_service.get_settings("core", org_unit_id=child.id)
        assert result["values"] == {"locale": "fr", "timezone": "Europe/London"}


# --- API level ----------------------------------------------------------------


def test_get_settings_with_bad_org_unit_is_404(synced, provision):
    token = _owner_token(provision, "orgset1")
    r = _req(
        "get",
        f"/api/core/settings/core?org_unit={uuid.uuid4()}",
        token,
        "orgset1",
    )
    assert r.status_code == 404


def test_put_settings_with_bad_org_unit_is_404(synced, provision):
    token = _owner_token(provision, "orgset2")
    r = _req(
        "put",
        f"/api/core/settings/core?org_unit={uuid.uuid4()}",
        token,
        "orgset2",
        {"values": {"timezone": "Europe/London"}},
    )
    assert r.status_code == 404


def test_put_settings_with_org_unit_overrides_only_that_subtree(synced, provision):
    token = _owner_token(provision, "orgset3")
    tenant = Tenant.objects.get(slug="orgset3")
    root, child, grandchild, sibling = _tree(tenant)

    r = _req(
        "put",
        f"/api/core/settings/core?org_unit={child.id}",
        token,
        "orgset3",
        {"values": {"timezone": "Europe/London"}},
    )
    assert r.status_code == 200
    assert r.json()["values"]["timezone"] == "Europe/London"

    r_sibling = _req(
        "get", f"/api/core/settings/core?org_unit={sibling.id}", token, "orgset3"
    )
    assert r_sibling.json()["values"]["timezone"] == "UTC"

    r_grandchild = _req(
        "get", f"/api/core/settings/core?org_unit={grandchild.id}", token, "orgset3"
    )
    assert r_grandchild.json()["values"]["timezone"] == "Europe/London"

    r_tenant = _req("get", "/api/core/settings/core", token, "orgset3")
    assert r_tenant.json()["values"]["timezone"] == "UTC"

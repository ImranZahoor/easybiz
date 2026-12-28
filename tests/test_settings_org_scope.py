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
    # `locale` is a KV-backed (org-scopable) core setting; `timezone` is tenant-wide by design
    # (it lives on the Tenant model), so it can't carry a per-unit override — see the service.
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"locale": "fr"}, uuid.uuid4(), org_unit_id=child.id
        )
        assert settings_service.get_value("core", "locale", child.id) == "fr"
        assert settings_service.get_value("core", "locale", grandchild.id) == "fr"
        assert settings_service.get_value("core", "locale", sibling.id) == "en"


def test_nearest_ancestor_override_wins(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"locale": "fr"}, uuid.uuid4(), org_unit_id=root.id
        )
        settings_service.put_settings(
            "core", {"locale": "de"}, uuid.uuid4(), org_unit_id=child.id
        )
        # grandchild inherits the nearer (child) override, not the farther root one
        assert settings_service.get_value("core", "locale", grandchild.id) == "de"
        assert settings_service.get_value("core", "locale", child.id) == "de"
        # sibling only sees the root override
        assert settings_service.get_value("core", "locale", sibling.id) == "fr"


def test_put_settings_at_org_scope_does_not_change_tenant_value(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"locale": "fr"}, uuid.uuid4(), org_unit_id=child.id
        )
        assert settings_service.get_value("core", "locale") == "en"
        assert settings_service.get_settings("core")["values"]["locale"] == "en"


def test_get_settings_for_a_unit_merges_defaults_tenant_and_org_overrides(synced, db_tenant):
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings("core", {"locale": "fr"}, uuid.uuid4())  # tenant default
        settings_service.put_settings(
            "core", {"timezone": "Europe/London"}, uuid.uuid4(), org_unit_id=child.id
        )
        result = settings_service.get_settings("core", org_unit_id=child.id)
        assert result["values"] == {"locale": "fr", "timezone": "Europe/London"}


def test_timezone_is_tenant_wide_not_org_scoped(synced, db_tenant):
    # Deliberate: timezone lives on the Tenant model (numbering/scheduling key off it), so an
    # "org-scoped" put applies tenant-wide — it is NOT a per-unit override. Guards against anyone
    # re-pointing the org-scope tests above back at timezone.
    with tenant_context(db_tenant):
        root, child, grandchild, sibling = _tree(db_tenant)
        settings_service.put_settings(
            "core", {"timezone": "Asia/Tokyo"}, uuid.uuid4(), org_unit_id=child.id
        )
        assert settings_service.get_value("core", "timezone", sibling.id) == "Asia/Tokyo"
        assert settings_service.get_value("core", "timezone") == "Asia/Tokyo"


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
        {"values": {"locale": "fr"}},
    )
    assert r.status_code == 200
    assert r.json()["values"]["locale"] == "fr"

    r_sibling = _req(
        "get", f"/api/core/settings/core?org_unit={sibling.id}", token, "orgset3"
    )
    assert r_sibling.json()["values"]["locale"] == "en"

    r_grandchild = _req(
        "get", f"/api/core/settings/core?org_unit={grandchild.id}", token, "orgset3"
    )
    assert r_grandchild.json()["values"]["locale"] == "fr"

    r_tenant = _req("get", "/api/core/settings/core", token, "orgset3")
    assert r_tenant.json()["values"]["locale"] == "en"

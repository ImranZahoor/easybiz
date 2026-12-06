import pytest
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.kernel.manifest import Manifest, ManifestError, parse_manifest
from easybiz.core.settings import service as settings_service
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users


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


def _limited_token(tenant, perms, email="limited@x.test"):
    """A user holding a role with exactly `perms` (so no `*`)."""
    with tenant_context(tenant):
        role = iam.create_role(tenant, f"role-{email}", perms, "")
        u = users.create_user(email, tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        return encode_tenant_token(u.id, tenant.schema_name)


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def test_get_settings_core_as_reader_returns_schema_and_values(synced, provision):
    token = _owner_token(provision, "set1")
    r = _req("get", "/api/core/settings/core", token, "set1")
    assert r.status_code == 200
    body = r.json()
    assert body["namespace"] == "core"
    assert body["fields"]["locale"]["type"] == "string"
    assert body["values"] == {"locale": "en", "timezone": "UTC"}


def test_list_settings_namespaces_returns_core_and_enabled_modules(synced, provision):
    provision(slug="setns", modules=("timesheets",))
    token = (
        Client()
        .post(
            "/api/auth/login",
            data={"email": "owner@setns.test", "password": "change-me-now"},
            content_type="application/json",
            HTTP_HOST="setns.localhost",
        )
        .json()["access_token"]
    )
    r = _req("get", "/api/core/settings", token, "setns")
    assert r.status_code == 200
    by_ns = {row["namespace"]: row["label"] for row in r.json()}
    assert by_ns["core"] == "General"
    assert by_ns["timesheets"] == "Timesheets"


def test_read_only_user_cannot_put(synced, provision):
    _owner_token(provision, "set2")
    tenant = Tenant.objects.get(slug="set2")
    reader = _limited_token(tenant, ["core.settings.read"], email="reader@set2.test")
    r = _req(
        "put",
        "/api/core/settings/core",
        reader,
        "set2",
        {"values": {"timezone": "Europe/London"}},
    )
    assert r.status_code == 403


def test_manage_user_can_override_a_value(synced, provision):
    _owner_token(provision, "set3")
    tenant = Tenant.objects.get(slug="set3")
    manager = _limited_token(tenant, ["core.settings.manage"], email="manager@set3.test")
    r = _req(
        "put",
        "/api/core/settings/core",
        manager,
        "set3",
        {"values": {"timezone": "Europe/London"}},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["namespace"] == "core"
    assert body["values"] == {"locale": "en", "timezone": "Europe/London"}


def test_bad_value_returns_422_with_field_error(synced, provision):
    token = _owner_token(provision, "set4")
    r = _req("put", "/api/core/settings/core", token, "set4", {"values": {"locale": 5}})
    assert r.status_code == 422
    body = r.json()
    assert any(e["field"] == "locale" for e in body["errors"])


def test_unknown_namespace_is_404(synced, provision):
    token = _owner_token(provision, "set5")
    r = _req("get", "/api/core/settings/nope", token, "set5")
    assert r.status_code == 404


def test_me_menu_includes_settings_only_with_the_read_permission(synced, provision):
    _owner_token(provision, "set6")
    tenant = Tenant.objects.get(slug="set6")
    reader = _limited_token(tenant, ["core.settings.read"], email="reader@set6.test")
    plain = _limited_token(tenant, [], email="plain@set6.test")

    reader_menu = _req("get", "/api/auth/me", reader, "set6").json()["menu"]
    assert any(item["label"] == "Settings" for item in reader_menu)

    plain_menu = _req("get", "/api/auth/me", plain, "set6").json()["menu"]
    assert not any(item["label"] == "Settings" for item in plain_menu)


# --- manifest settings + module-namespace resolution (unit-level) ----------


def test_parse_manifest_normalises_settings_block():
    m = parse_manifest(
        {
            "id": "widgets",
            "version": "1.0.0",
            "settings": {"schema": {"limit": {"type": "integer"}}, "defaults": {"limit": 5}},
        }
    )
    assert m.settings == {"schema": {"limit": {"type": "integer"}}, "defaults": {"limit": 5}}
    assert m.to_dict()["settings"] == m.settings


def test_parse_manifest_rejects_non_dict_settings():
    with pytest.raises(ManifestError):
        parse_manifest({"id": "widgets", "version": "1.0.0", "settings": ["nope"]})


def test_parse_manifest_defaults_settings_to_empty_dict():
    m = parse_manifest({"id": "widgets", "version": "1.0.0"})
    assert m.settings == {}


# Module-namespace resolution: an enabled module's manifest settings is exposed, a disabled
# or unknown one stays hidden. We stub the registry/state lookups (mirroring iam.menu_for's
# wiring) rather than register a throwaway module, matching how other manifest/registry unit
# tests isolate the process-global registry. The end-to-end disabled-hidden-with-stored-rows
# behaviour lands with Task 3's timesheets settings wiring.


def test_namespace_spec_resolves_an_enabled_modules_settings(monkeypatch, synced, db_tenant):
    fake = Manifest(
        id="widgets",
        version="1.0.0",
        name="Widgets",
        settings={"schema": {"limit": {"type": "integer"}}, "defaults": {"limit": 5}},
    )
    monkeypatch.setattr(
        settings_service.registry, "manifest", lambda mid: fake if mid == "widgets" else None
    )
    monkeypatch.setattr(settings_service.state, "enabled_module_ids", lambda tenant: {"widgets"})
    with tenant_context(db_tenant):
        assert settings_service.namespace_spec("widgets") == fake.settings


def test_namespace_spec_hides_a_disabled_modules_namespace(monkeypatch, synced, db_tenant):
    fake = Manifest(
        id="widgets",
        version="1.0.0",
        name="Widgets",
        settings={"schema": {"limit": {"type": "integer"}}, "defaults": {"limit": 5}},
    )
    monkeypatch.setattr(settings_service.registry, "manifest", lambda mid: fake)
    monkeypatch.setattr(settings_service.state, "enabled_module_ids", lambda tenant: set())
    with tenant_context(db_tenant):
        assert settings_service.namespace_spec("widgets") is None


def test_namespace_spec_hides_an_enabled_module_with_no_settings(monkeypatch, synced, db_tenant):
    bare = Manifest(id="widgets", version="1.0.0", name="Widgets")
    monkeypatch.setattr(settings_service.registry, "manifest", lambda mid: bare)
    monkeypatch.setattr(settings_service.state, "enabled_module_ids", lambda tenant: {"widgets"})
    with tenant_context(db_tenant):
        assert settings_service.namespace_spec("widgets") is None

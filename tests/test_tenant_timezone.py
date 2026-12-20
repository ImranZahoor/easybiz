import uuid

import pytest
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.settings import service as settings_service
from easybiz.core.settings.service import SettingsError
from easybiz.core.tenancy.models import Tenant


def _owner_token(provision, slug):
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


def test_default_timezone_is_utc(synced, provision):
    tenant = provision(slug="tz1")
    with tenant_context(tenant):
        assert commands.get_tenant_timezone() == "UTC"


def test_set_and_get_timezone_via_core_settings(synced, provision):
    # Timezone lives in the general (core) settings namespace and persists to the Tenant field —
    # the single source read by numbering and notification scheduling.
    tenant = provision(slug="tz2")
    with tenant_context(tenant):
        settings_service.put_settings("core", {"timezone": "Asia/Karachi"}, uuid.uuid4())
        assert commands.get_tenant_timezone() == "Asia/Karachi"
    assert Tenant.objects.get(slug="tz2").timezone == "Asia/Karachi"


def test_set_invalid_timezone_raises(synced, provision):
    tenant = provision(slug="tz3")
    with tenant_context(tenant):
        with pytest.raises(SettingsError):
            settings_service.put_settings("core", {"timezone": "Not/AZone"}, uuid.uuid4())


def test_timezone_api_roundtrip_via_settings(synced, provision):
    token = _owner_token(provision, "tz4")
    assert _req("get", "/api/core/settings/core", token, "tz4").json()["values"]["timezone"] == "UTC"
    r = _req("put", "/api/core/settings/core", token, "tz4", {"values": {"timezone": "Europe/Paris"}})
    assert r.status_code == 200 and r.json()["values"]["timezone"] == "Europe/Paris"
    assert _req("get", "/api/core/settings/core", token, "tz4").json()["values"]["timezone"] == "Europe/Paris"


def test_timezone_api_rejects_invalid(synced, provision):
    token = _owner_token(provision, "tz5")
    assert _req("put", "/api/core/settings/core", token, "tz5", {"values": {"timezone": "X/Y"}}).status_code == 422

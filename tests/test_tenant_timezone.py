import pytest
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.notifications import commands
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


def test_set_and_get_timezone(synced, provision):
    tenant = provision(slug="tz2")
    with tenant_context(tenant):
        commands.set_tenant_timezone("Asia/Karachi")
        assert commands.get_tenant_timezone() == "Asia/Karachi"
    assert Tenant.objects.get(slug="tz2").timezone == "Asia/Karachi"


def test_set_invalid_timezone_raises(synced, provision):
    tenant = provision(slug="tz3")
    with tenant_context(tenant):
        with pytest.raises(DomainError):
            commands.set_tenant_timezone("Not/AZone")


def test_timezone_api_roundtrip(synced, provision):
    token = _owner_token(provision, "tz4")
    assert _req("get", "/api/core/notifications/timezone", token, "tz4").json()["timezone"] == "UTC"
    r = _req("put", "/api/core/notifications/timezone", token, "tz4", {"timezone": "Europe/Paris"})
    assert r.status_code == 200 and r.json()["timezone"] == "Europe/Paris"
    assert _req("get", "/api/core/notifications/timezone", token, "tz4").json()["timezone"] == "Europe/Paris"


def test_timezone_api_rejects_invalid(synced, provision):
    token = _owner_token(provision, "tz5")
    assert _req("put", "/api/core/notifications/timezone", token, "tz5", {"timezone": "X/Y"}).status_code == 400

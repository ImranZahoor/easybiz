from cryptography.fernet import Fernet
from django.test import Client, override_settings
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users

_KEY = Fernet.generate_key().decode()
URL = "https://93.184.216.34/hook"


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


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_webhook_crud_roundtrip_hides_secret(synced, provision):
    token = _owner(provision, "wha1")
    r = _req("post", "/api/core/notifications/webhooks", token, "wha1",
             {"url": URL, "kinds": ["core.role_changed"], "is_active": True, "secret": "s3cr3t"})
    assert r.status_code == 201
    wid = r.json()["id"]
    listing = _req("get", "/api/core/notifications/webhooks", token, "wha1").json()
    assert "s3cr3t" not in str(listing)
    assert listing[0]["secret_configured"] is True

    # PUT with empty secret preserves it
    r = _req("put", f"/api/core/notifications/webhooks/{wid}", token, "wha1",
             {"url": URL, "kinds": ["core.role_changed"], "is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False and r.json()["secret_configured"] is True

    assert _req("delete", f"/api/core/notifications/webhooks/{wid}", token, "wha1").status_code == 204
    assert _req("get", "/api/core/notifications/webhooks", token, "wha1").json() == []


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_webhook_rejects_insecure_url(synced, provision):
    token = _owner(provision, "wha2")
    r = _req("post", "/api/core/notifications/webhooks", token, "wha2",
             {"url": "http://93.184.216.34/h", "kinds": ["core.role_changed"]})
    assert r.status_code == 400
    r = _req("post", "/api/core/notifications/webhooks", token, "wha2",
             {"url": "https://127.0.0.1/h", "kinds": ["core.role_changed"]})
    assert r.status_code == 400


def test_webhook_api_requires_permission(synced, provision):
    _owner(provision, "wha3")
    tenant = Tenant.objects.get(slug="wha3")
    tok = _limited_token(tenant, ["core.user.read"])
    assert _req("get", "/api/core/notifications/webhooks", tok, "wha3").status_code == 403

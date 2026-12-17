from cryptography.fernet import Fernet
from django.test import Client, override_settings
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users

_KEY = Fernet.generate_key().decode()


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
def test_set_and_get_channel_config_hides_secret(synced, provision):
    token = _owner(provision, "ncc1")
    r = _req(
        "put",
        "/api/core/notifications/channels/email",
        token,
        "ncc1",
        {"is_enabled": True, "config": {"host": "smtp.x", "port": 587}, "secret": "pw"},
    )
    assert r.status_code == 200
    listing = _req("get", "/api/core/notifications/channels", token, "ncc1").json()
    assert "pw" not in str(listing)
    email = next(c for c in listing if c["channel"] == "email")
    assert email["is_enabled"] is True and email["secret_configured"] is True
    assert "secret" not in email

    tenant = Tenant.objects.get(slug="ncc1")
    with tenant_context(tenant):
        from easybiz.core.notifications import commands, queries
        from easybiz.core.notifications.models import ChannelConfig

        row = ChannelConfig.objects.get(channel="email")
        assert row.secret_enc and row.secret_enc != "pw"
        assert commands.channel_secret("email") == "pw"
        assert "email" in queries.enabled_channel_keys()


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_put_requires_permission(synced, provision):
    _owner(provision, "ncc2")
    tenant = Tenant.objects.get(slug="ncc2")
    tok = _limited_token(tenant, ["core.user.read"])
    r = _req(
        "put",
        "/api/core/notifications/channels/email",
        tok,
        "ncc2",
        {"is_enabled": True, "config": {}},
    )
    assert r.status_code == 403


@override_settings(EASYBIZ_SECRET_KEY="")
def test_secret_without_key_is_400(synced, provision):
    token = _owner(provision, "ncc3")
    r = _req(
        "put",
        "/api/core/notifications/channels/email",
        token,
        "ncc3",
        {"is_enabled": True, "config": {}, "secret": "pw"},
    )
    assert r.status_code == 400

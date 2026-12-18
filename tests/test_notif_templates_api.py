from django.test import Client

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
    from django_tenants.utils import tenant_context

    with tenant_context(tenant):
        role = iam.create_role(tenant, "limited", perms, "")
        u = users.create_user("limited@x.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        return encode_tenant_token(u.id, tenant.schema_name)


def test_template_catalog_and_override_roundtrip(synced, provision):
    token = _owner(provision, "tpa1")
    catalog = _req("get", "/api/core/notifications/templates", token, "tpa1").json()
    row = next(c for c in catalog if c["kind"] == "core.invite" and c["channel"] == "email")
    assert row["overridden"] is False and row["subject"] == "You've been invited to {{ target }}"

    r = _req(
        "put",
        "/api/core/notifications/templates/core.invite/email",
        token,
        "tpa1",
        {"subject": "Custom", "body": "B"},
    )
    assert r.status_code == 200
    catalog = _req("get", "/api/core/notifications/templates", token, "tpa1").json()
    row = next(c for c in catalog if c["kind"] == "core.invite" and c["channel"] == "email")
    assert row["overridden"] is True and row["subject"] == "Custom"

    assert _req("delete", "/api/core/notifications/templates/core.invite/email", token, "tpa1").status_code == 204
    catalog = _req("get", "/api/core/notifications/templates", token, "tpa1").json()
    row = next(c for c in catalog if c["kind"] == "core.invite" and c["channel"] == "email")
    assert row["overridden"] is False


def test_template_api_html_body_roundtrip(synced, provision):
    token = _owner(provision, "tpa5")
    catalog = _req("get", "/api/core/notifications/templates", token, "tpa5").json()
    row = next(c for c in catalog if c["kind"] == "core.invite" and c["channel"] == "email")
    assert row["html_body"] == ""

    r = _req(
        "put",
        "/api/core/notifications/templates/core.invite/email",
        token,
        "tpa5",
        {"subject": "S", "body": "B", "html_body": "<b>hi</b>"},
    )
    assert r.status_code == 200 and r.json()["html_body"] == "<b>hi</b>"
    catalog = _req("get", "/api/core/notifications/templates", token, "tpa5").json()
    row = next(c for c in catalog if c["kind"] == "core.invite" and c["channel"] == "email")
    assert row["html_body"] == "<b>hi</b>"


def test_template_api_requires_permission(synced, provision):
    _owner(provision, "tpa2")
    tenant = Tenant.objects.get(slug="tpa2")
    tok = _limited_token(tenant, ["core.user.read"])
    assert _req("get", "/api/core/notifications/templates", tok, "tpa2").status_code == 403


def test_template_rejects_invalid_channel(synced, provision):
    token = _owner(provision, "tpa4")
    r = _req(
        "put",
        "/api/core/notifications/templates/core.invite/in_app",
        token,
        "tpa4",
        {"subject": "x", "body": "y"},
    )
    assert r.status_code == 400


def test_notifications_nav_entry_gated(synced, provision):
    token = _owner(provision, "tpa3")
    me = _req("get", "/api/auth/me", token, "tpa3").json()
    assert any(item["route"] == "/notifications" for item in me["menu"])
    tenant = Tenant.objects.get(slug="tpa3")
    tok = _limited_token(tenant, ["core.user.read"])
    me2 = _req("get", "/api/auth/me", tok, "tpa3").json()
    assert not any(item["route"] == "/notifications" for item in me2["menu"])

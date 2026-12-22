import uuid
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "payroll"))
    return (
        Client()
        .post("/api/auth/login", data={"email": f"owner@{slug}.test", "password": "change-me-now"},
              content_type="application/json", HTTP_HOST=f"{slug}.localhost")
        .json()["access_token"]
    )


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def test_requires_permission(synced, provision):
    _owner(provision, "la1")
    tenant = Tenant.objects.get(slug="la1")
    with tenant_context(tenant):
        u = users.create_user("lim@la1.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _req("get", "/api/payroll/loans", tok, "la1").status_code == 403


def test_create_list_close_loan(synced, provision):
    token = _owner(provision, "la2")
    created = _req("post", "/api/payroll/loans", token, "la2",
                   {"employee_id": str(uuid.uuid4()), "principal": "50000", "installment": "10000"})
    assert created.status_code == 201
    loan_id = created.json()["id"]
    assert Decimal(created.json()["balance"]) == Decimal("50000") and created.json()["status"] == "active"
    rows = _req("get", "/api/payroll/loans", token, "la2").json()
    assert any(r["id"] == loan_id for r in rows)
    closed = _req("post", f"/api/payroll/loans/{loan_id}/close", token, "la2")
    assert closed.status_code == 200 and closed.json()["status"] == "closed"

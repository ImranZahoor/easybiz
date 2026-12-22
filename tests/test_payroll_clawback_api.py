import uuid
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "payroll"))
    return Client().post("/api/auth/login",
                         data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return encode_tenant_token(u.id, tenant.schema_name)


def _cb(emp_id, status=ClawbackStatus.PENDING_APPROVAL.value, amount="10000"):
    return ClawbackObligation.objects.create(
        employee_id=emp_id, source_payslip_id=uuid.uuid4(), amount=Decimal(amount), balance=Decimal(amount),
        status=status, number="CB-1")


def test_list_requires_permission(synced, provision):
    _owner(provision, "cba1")
    tenant = Tenant.objects.get(slug="cba1")
    tok = _token(tenant, "limited@cba1.test", [])
    assert _req("get", "/api/payroll/clawbacks", tok, "cba1").status_code == 403


def test_list_filters(synced, provision):
    token = _owner(provision, "cba2")
    tenant = Tenant.objects.get(slug="cba2")
    emp = uuid.uuid4()
    with tenant_context(tenant):
        _cb(emp, ClawbackStatus.PENDING_APPROVAL.value)
        _cb(uuid.uuid4(), ClawbackStatus.PENDING_APPROVAL.value)
    rows = _req("get", f"/api/payroll/clawbacks?employee_id={emp}", token, "cba2").json()
    assert len(rows) == 1 and rows[0]["status"] == "pending_approval"


def test_approve_endpoint(synced, provision):
    token = _owner(provision, "cba3")
    tenant = Tenant.objects.get(slug="cba3")
    with tenant_context(tenant):
        cb = _cb(uuid.uuid4())
    r = _req("post", f"/api/payroll/clawbacks/{cb.id}/approve", token, "cba3", {"instalment": "3000"})
    assert r.status_code == 200 and r.json()["status"] == "active" and Decimal(r.json()["instalment"]) == Decimal("3000")


def test_cancel_endpoint(synced, provision):
    token = _owner(provision, "cba4")
    tenant = Tenant.objects.get(slug="cba4")
    with tenant_context(tenant):
        cb = _cb(uuid.uuid4())
    r = _req("post", f"/api/payroll/clawbacks/{cb.id}/cancel", token, "cba4")
    assert r.status_code == 200 and r.json()["status"] == "cancelled"

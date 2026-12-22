import uuid
from datetime import date
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.payroll.enums import CarryForwardStatus
from easybiz.modules.payroll.models import DeductionCarryForward, PayComponent, PayGroup

FROM = date(2020, 1, 1)


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "payroll"))
    return Client().post("/api/auth/login",
                         data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug):
    return getattr(Client(), method)(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return encode_tenant_token(u.id, tenant.schema_name)


def test_carry_forward_list_requires_permission(synced, provision):
    _owner(provision, "cfa1")
    tenant = Tenant.objects.get(slug="cfa1")
    tok = _token(tenant, "limited@cfa1.test", [])
    assert _req("get", "/api/payroll/carry-forward", tok, "cfa1").status_code == 403


def test_carry_forward_list_returns_open_rows(synced, provision):
    token = _owner(provision, "cfa2")
    tenant = Tenant.objects.get(slug="cfa2")
    emp_id = uuid.uuid4()
    with tenant_context(tenant):
        DeductionCarryForward.objects.create(employee_id=emp_id, component_code="ins",
                                              source_payslip_id=uuid.uuid4(), original_amount=Decimal("500"),
                                              balance=Decimal("500"), status=CarryForwardStatus.OPEN.value)
        DeductionCarryForward.objects.create(employee_id=uuid.uuid4(), component_code="ins",
                                             source_payslip_id=uuid.uuid4(), original_amount=Decimal("99"),
                                             balance=Decimal("99"), status=CarryForwardStatus.OPEN.value)
    rows = _req("get", f"/api/payroll/carry-forward?employee_id={emp_id}", token, "cfa2").json()
    assert len(rows) == 1 and rows[0]["balance"] == "500.0000"


def test_paygroup_out_exposes_min_net(synced, provision):
    token = _owner(provision, "cfa3")
    tenant = Tenant.objects.get(slug="cfa3")
    with tenant_context(tenant):
        PayGroup.objects.create(code="m", name="M", min_net=Decimal("25000"))
    body = _req("get", "/api/payroll/pay-groups", token, "cfa3").json()
    assert body[0]["min_net"] == "25000.0000"


def test_component_out_exposes_deferrable(synced, provision):
    token = _owner(provision, "cfa4")
    tenant = Tenant.objects.get(slug="cfa4")
    with tenant_context(tenant):
        PayComponent.objects.create(code="ins", name="Ins", kind="deduction", method="fixed",
                                    config={"amount": "1"}, deferrable=True, deferral_priority=50,
                                    effective_from=FROM)
    body = _req("get", "/api/payroll/components", token, "cfa4").json()
    ins = next(c for c in body if c["code"] == "ins")
    assert ins["deferrable"] is True and ins["deferral_priority"] == 50

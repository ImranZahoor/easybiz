from datetime import date
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.enums import PaymentMethod
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    Payslip,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "payroll"))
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


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return u, encode_tenant_token(u.id, tenant.schema_name)


def test_requires_permission(synced, provision):
    _owner(provision, "pa1")
    tenant = Tenant.objects.get(slug="pa1")
    _u, tok = _token(tenant, "limited@pa1.test", [])
    assert _req("get", "/api/payroll/components", tok, "pa1").status_code == 403


def test_validate_rejects_cycle(synced, provision):
    token = _owner(provision, "pa2")
    r = _req("post", "/api/payroll/components/validate", token, "pa2",
             {"code": "x", "method": "formula", "config": {"formula": "x + 1"}})
    assert r.status_code == 422


def test_full_flow_via_api(synced, provision):
    token = _owner(provision, "pa3")
    tenant = Tenant.objects.get(slug="pa3")
    # Setup: a cash-paid employee in a monthly group (cash avoids needing an approved bank account).
    with tenant_context(tenant):
        PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                    config={"amount": "50000"}, effective_from=FROM)
        s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
        StructureComponent.objects.create(structure=s, component_code="basic", order=0)
        g = PayGroup.objects.create(code="m", name="Monthly", proration="fixed_26", hours_per_day=Decimal("8"))
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g,
                                      amount=Decimal("50000"), payment_method=PaymentMethod.CASH.value)
    approver, _ = _token(tenant, "app@pa3.test", ["payroll_approver"])

    run = _req("post", "/api/payroll/runs", token, "pa3",
               {"pay_group_id": str(g.id), "period_start": PS.isoformat(), "period_end": PE.isoformat()}).json()
    run_id = run["id"]
    assert _req("post", f"/api/payroll/runs/{run_id}/compute", token, "pa3").json()["employee_count"] == 1
    assert _req("post", f"/api/payroll/runs/{run_id}/submit", token, "pa3").json()["status"] == "pending_approval"
    with tenant_context(tenant):
        task = ApprovalRequest.objects.get(entity_id=run_id, status="pending").tasks.get(status="pending")
        workflow.act(task.id, approver.id, "approve")
    assert _req("post", f"/api/payroll/runs/{run_id}/mark-paid", token, "pa3").json()["status"] == "paid"
    sheet = _req("get", f"/api/payroll/runs/{run_id}/cash-sheet", token, "pa3")
    assert sheet.status_code == 200 and "E1" in sheet.content.decode()


def test_my_payslips_returns_only_own(synced, provision):
    _owner(provision, "pa4")
    tenant = Tenant.objects.get(slug="pa4")
    user, tok = _token(tenant, "emp@pa4.test", ["hr_employee"])  # ESS role holds payslip.read_own
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=FROM, user_id=user.id)
        other = Employee.objects.create(employee_no="E2", first_name="O", last_name="X", hire_date=FROM)
        g = PayGroup.objects.create(code="m", name="M")
        Payslip.objects.create(employee_id=emp.id, pay_group=g, period_start=PS, period_end=PE)
        Payslip.objects.create(employee_id=other.id, pay_group=g, period_start=PS, period_end=PE)
    rows = _req("get", "/api/payroll/payslips/mine", tok, "pa4").json()
    assert len(rows) == 1 and rows[0]["employee_id"] == str(emp.id)

    # An employee can open their OWN payslip detail (read_own), but not another's.
    own_id = rows[0]["id"]
    with tenant_context(tenant):
        others = Payslip.objects.get(employee_id=other.id)
    assert _req("get", f"/api/payroll/payslips/{own_id}", tok, "pa4").status_code == 200
    assert _req("get", f"/api/payroll/payslips/{others.id}", tok, "pa4").status_code == 403

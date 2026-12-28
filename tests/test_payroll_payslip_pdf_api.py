import uuid
from datetime import date
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.models import PayComponent, PayGroup, Payslip, PayslipLine
from tests.test_payroll_api import _owner, _token


def _make_payslip(tenant):
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E-9", first_name="Sana", last_name="Malik", hire_date=date(2024, 1, 1))
        basic = PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed", effective_from=date(2020, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        slip = Payslip.objects.create(employee_id=emp.id, pay_group=pg, period_start=date(2025, 7, 1),
                                      period_end=date(2025, 7, 31), number="PS-2025-00001", currency="PKR",
                                      gross=Decimal("100000"), total_deductions=Decimal("0"), net=Decimal("100000"))
        PayslipLine.objects.create(payslip=slip, sequence=1, component_code="basic", component_version_id=basic.id, kind="earning", method="fixed", amount=Decimal("100000"))
        return slip.id


def _get(path, token, slug):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_payslip_pdf_download_ok(synced, provision):
    token = _owner(provision, "ppdf1")
    tenant = Tenant.objects.get(slug="ppdf1")
    pid = _make_payslip(tenant)
    r = _get(f"/api/payroll/payslips/{pid}/pdf", token, "ppdf1")
    assert r.status_code == 200
    assert r["Content-Type"] == "application/pdf"
    assert r["Content-Disposition"] == 'attachment; filename="payslip-PS-2025-00001.pdf"'
    assert r.content.startswith(b"%PDF")


def test_payslip_pdf_missing_is_404(synced, provision):
    token = _owner(provision, "ppdf2")
    r = _get(f"/api/payroll/payslips/{uuid.uuid4()}/pdf", token, "ppdf2")
    assert r.status_code == 404


def test_read_own_can_download_own_but_not_another(synced, provision):
    _owner(provision, "ppdf4")
    tenant = Tenant.objects.get(slug="ppdf4")
    user, mine_token = _token(tenant, "mine@ppdf4.test", ["hr_employee"])  # ESS role holds payslip.read_own
    pid = _make_payslip(tenant)  # employee E-9
    with tenant_context(tenant):
        slip = Payslip.objects.get(id=pid)
        Employee.objects.filter(id=slip.employee_id).update(user_id=user.id)  # link ESS user to E-9
        other = Employee.objects.create(employee_no="E-8", first_name="Omar", last_name="Khan", hire_date=date(2024, 1, 1))
        other_id = Payslip.objects.create(employee_id=other.id, pay_group=slip.pay_group, period_start=date(2025, 7, 1),
                                          period_end=date(2025, 7, 31), number="PS-2025-00002", currency="PKR",
                                          gross=Decimal("1"), total_deductions=Decimal("0"), net=Decimal("1")).id
    assert _get(f"/api/payroll/payslips/{pid}/pdf", mine_token, "ppdf4").status_code == 200
    assert _get(f"/api/payroll/payslips/{other_id}/pdf", mine_token, "ppdf4").status_code == 403


def test_payslip_pdf_without_permission_is_403(synced, provision):
    token = _owner(provision, "ppdf3")
    tenant = Tenant.objects.get(slug="ppdf3")
    pid = _make_payslip(tenant)
    with tenant_context(tenant):
        u = users.create_user("nobody@ppdf3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])  # no payslip read/read_own
        nobody = encode_tenant_token(u.id, tenant.schema_name)
    r = _get(f"/api/payroll/payslips/{pid}/pdf", nobody, "ppdf3")
    assert r.status_code == 403

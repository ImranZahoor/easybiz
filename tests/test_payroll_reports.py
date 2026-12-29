from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.reporting import reports as rep
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.models import PayGroup, PayRun, Payslip


def _approved_run(pg):
    return PayRun.objects.create(pay_group=pg, period_start=date(2025, 7, 1), period_end=date(2025, 7, 31),
                                 number="PR-1", status="approved")


_SLIP_N = [0]


def _slip(emp_id, pg, net, gross, ded, start, run=None):
    _SLIP_N[0] += 1
    return Payslip.objects.create(employee_id=emp_id, pay_group=pg, pay_run=run, period_start=start, period_end=start,
                                  number=f"PS-{_SLIP_N[0]}", currency="PKR", gross=Decimal(gross),
                                  total_deductions=Decimal(ded), net=Decimal(net), status="paid")


def test_payroll_register_totals(synced, provision):
    tenant = provision(slug="prr1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        e = Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        run = _approved_run(pg)
        _slip(e.id, pg, "99500", "100000", "500", date(2025, 7, 1), run)
        _slip(e.id, pg, "99000", "100000", "1000", date(2025, 8, 1), run)
        out = rep.run_report("payroll.register", {"date_from": "2025-07-01", "date_to": "2025-07-31"}, perms={"payroll.payslip.read"})
        assert out["context"]["count"] == 1  # only July
        assert out["context"]["total_net"] == "99,500.00"
        assert out["rows"][0]["name"] == "Ada L"


def test_cost_by_department_groups(synced, provision):
    tenant = provision(slug="prr2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        from easybiz.core.org import service as org
        unit = org.create_unit("Platform", kind="department")
        e1 = Employee.objects.create(employee_no="E1", first_name="A", last_name="A", hire_date=date(2024, 1, 1), org_unit_id=unit.id)
        e2 = Employee.objects.create(employee_no="E2", first_name="B", last_name="B", hire_date=date(2024, 1, 1))  # no dept
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        run = _approved_run(pg)
        _slip(e1.id, pg, "50000", "60000", "10000", date(2025, 7, 1), run)
        _slip(e2.id, pg, "40000", "45000", "5000", date(2025, 7, 1), run)
        out = rep.run_report("payroll.cost_by_department", {"date_from": "2025-07-01", "date_to": "2025-07-31"}, perms={"payroll.payslip.read"})
        by_dept = {r["department"]: r for r in out["rows"]}
        assert by_dept["Platform"]["net"] == "50,000.00" and by_dept["Platform"]["headcount"] == 1
        assert by_dept["—"]["net"] == "40,000.00"
        assert out["context"]["total_net"] == "90,000.00"


def test_register_empty_period_ok(synced, provision):
    tenant = provision(slug="prr3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        out = rep.run_report("payroll.register", {"date_from": "2030-01-01", "date_to": "2030-01-31"}, perms={"payroll.payslip.read"})
        assert out["rows"] == [] and out["context"]["total_net"] == "0.00"
        assert rep.render_report_pdf("payroll.register", {}, perms={"payroll.payslip.read"}).startswith(b"%PDF")


def test_register_excludes_draft_run_payslips(synced, provision):
    tenant = provision(slug="prr4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        e = Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        draft = PayRun.objects.create(pay_group=pg, period_start=date(2025, 7, 1), period_end=date(2025, 7, 31), number="PR-D", status="draft")
        _slip(e.id, pg, "99500", "100000", "500", date(2025, 7, 1), draft)
        out = rep.run_report("payroll.register", {"date_from": "2025-07-01", "date_to": "2025-07-31"}, perms={"payroll.payslip.read"})
        assert out["rows"] == [] and out["context"]["total_net"] == "0.00"  # draft run excluded


def test_report_rejects_reversed_date_range(synced, provision):
    import pytest
    from easybiz.core.reporting.errors import ReportingError
    tenant = provision(slug="prr5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(ReportingError) as e:
            rep.run_report("payroll.register", {"date_from": "2025-12-31", "date_to": "2025-01-01"}, perms={"payroll.payslip.read"})
        assert e.value.status == 422

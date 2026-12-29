from datetime import date

from django_tenants.utils import tenant_context

from easybiz.core.reporting import reports as rep
from easybiz.modules.hr.models import Employee


def test_headcount_report(synced, provision):
    tenant = provision(slug="hrr1", modules=("hr",))
    with tenant_context(tenant):
        from easybiz.core.org import service as org
        unit = org.create_unit("Platform", kind="department")
        Employee.objects.create(employee_no="E1", first_name="A", last_name="A", hire_date=date(2024, 1, 1), org_unit_id=unit.id, status="active")
        Employee.objects.create(employee_no="E2", first_name="B", last_name="B", hire_date=date(2024, 1, 1), status="active")
        out = rep.run_report("hr.headcount", {}, perms={"hr.employee.read"})
        assert out["context"]["total"] == 2
        depts = {r["group"]: r["count"] for r in out["context"]["by_department"]}
        assert depts.get("Platform") == 1 and depts.get("—") == 1
        assert rep.render_report_pdf("hr.headcount", {}, perms={"hr.employee.read"}).startswith(b"%PDF")


def test_turnover_tenure_report(synced, provision):
    tenant = provision(slug="hrr2", modules=("hr",))
    with tenant_context(tenant):
        Employee.objects.create(employee_no="E1", first_name="A", last_name="A", hire_date=date(2025, 3, 1), status="active")
        Employee.objects.create(employee_no="E2", first_name="B", last_name="B", hire_date=date(2020, 1, 1),
                                termination_date=date(2025, 6, 1), status="terminated")
        out = rep.run_report("hr.turnover_tenure", {"date_from": "2025-01-01", "date_to": "2025-12-31"}, perms={"hr.report.read"})
        assert out["context"]["hires"] == 1 and out["context"]["terminations"] == 1 and out["context"]["net"] == 0
        assert out["context"]["active"] == 1  # only the non-terminated one


def test_turnover_requires_report_perm(synced, provision):
    import pytest
    from easybiz.core.reporting.errors import ReportingError
    tenant = provision(slug="hrr3", modules=("hr",))
    with tenant_context(tenant):
        with pytest.raises(ReportingError) as e:
            rep.run_report("hr.turnover_tenure", {}, perms={"hr.employee.read"})  # lacks hr.report.read
        assert e.value.status == 403

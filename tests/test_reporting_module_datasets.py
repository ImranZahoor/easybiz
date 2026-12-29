from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.reporting import datasets as ds
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.models import PayGroup, Payslip


def test_hr_employees_dataset_rows_and_filter(synced, provision):
    tenant = provision(slug="rds1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1), status="active")
        Employee.objects.create(employee_no="E2", first_name="Omar", last_name="K", hire_date=date(2025, 1, 1), status="terminated")
        cols, rows = ds.run_dataset("hr.employees", {}, perms={"hr.employee.read"})
        assert {c.name for c in cols} >= {"employee_no", "name", "status", "hire_date"}
        assert {r["name"] for r in rows} == {"Ada L", "Omar K"}
        _, active = ds.run_dataset("hr.employees", {"filters": {"status": "active"}}, perms={"hr.employee.read"})
        assert [r["employee_no"] for r in active] == ["E1"]
        _, recent = ds.run_dataset("hr.employees", {"date_from": "2024-07-01"}, perms={"hr.employee.read"})
        assert [r["employee_no"] for r in recent] == ["E2"]


def test_payroll_payslips_dataset_rows(synced, provision):
    tenant = provision(slug="rds2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E9", first_name="Sana", last_name="Malik", hire_date=date(2024, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        Payslip.objects.create(employee_id=emp.id, pay_group=pg, period_start=date(2025, 7, 1), period_end=date(2025, 7, 31),
                               number="PS-1", currency="PKR", gross=Decimal("100000"), total_deductions=Decimal("500"), net=Decimal("99500"), status="paid")
        cols, rows = ds.run_dataset("payroll.payslips", {}, perms={"payroll.payslip.read"})
        assert {c.name for c in cols} >= {"employee_no", "net", "status"}
        assert rows[0]["employee_no"] == "E9" and rows[0]["name"] == "Sana Malik" and rows[0]["net"] == "99500.0000"


def test_dataset_rows_are_tenant_isolated(synced, provision):
    a = provision(slug="rds3a", modules=("hr",))
    b = provision(slug="rds3b", modules=("hr",))
    with tenant_context(a):
        Employee.objects.create(employee_no="A1", first_name="A", last_name="A", hire_date=date(2024, 1, 1))
    with tenant_context(b):
        _, rows = ds.run_dataset("hr.employees", {}, perms={"hr.employee.read"})
        assert rows == []  # tenant B sees none of A's rows

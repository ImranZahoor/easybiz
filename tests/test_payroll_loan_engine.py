from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.enums import LoanStatus
from easybiz.modules.payroll.models import (
    EmployeeLoan,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _setup(max_pct="1.00"):
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "60000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"),
                                max_deduction_pct=Decimal(max_pct))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g, amount=Decimal("60000"))
    return g, emp


def _loan(emp, installment, balance):
    return EmployeeLoan.objects.create(employee_id=emp.id, principal=Decimal(balance), installment=Decimal(installment),
                                       balance=Decimal(balance), number="LN-1", status=LoanStatus.ACTIVE.value)


def _loan_line(slip):
    return next((l for l in slip.lines.all() if l.component_code == "loan"), None)


def test_loan_recovery_affordable_and_balance_unchanged_at_compute(synced, provision):
    tenant = provision(slug="le1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()
        loan = _loan(emp, "10000", "50000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _loan_line(slip).amount == Decimal("10000.00") and slip.net == Decimal("50000.00")
        loan.refresh_from_db()
        assert loan.balance == Decimal("50000.0000")  # compute never writes the balance


def test_loan_capped_by_deduction_pct(synced, provision):
    tenant = provision(slug="le2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(max_pct="0.50")  # cap = 30,000 of 60,000 gross
        _loan(emp, "40000", "40000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _loan_line(slip).amount == Decimal("30000.00") and slip.net == Decimal("30000.00")


def test_loan_capped_by_balance(synced, provision):
    tenant = provision(slug="le3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()
        _loan(emp, "10000", "5000")  # only 5,000 left to recover
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _loan_line(slip).amount == Decimal("5000.00")


def test_loan_never_drives_net_negative(synced, provision):
    tenant = provision(slug="le4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()  # cap 1.00
        _loan(emp, "100000", "100000")  # installment far exceeds the 60,000 gross
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _loan_line(slip).amount == Decimal("60000.00") and slip.net == Decimal("0.00")

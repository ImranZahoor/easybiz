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


def _setup(min_net="0", max_pct="1.00", deduction=None, hire=FROM, proration="fixed_26"):
    """deduction: (amount, deferrable, priority) added to the structure, else none."""
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "60000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    if deduction is not None:
        amount, deferrable, priority = deduction
        PayComponent.objects.create(code="ded", name="Ded", kind="deduction", method="fixed",
                                    config={"amount": amount}, deferrable=deferrable,
                                    deferral_priority=priority, effective_from=FROM)
        StructureComponent.objects.create(structure=s, component_code="ded", order=1)
    g = PayGroup.objects.create(code="m", name="M", proration=proration, hours_per_day=Decimal("8"),
                                max_deduction_pct=Decimal(max_pct), min_net=Decimal(min_net))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=hire)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g, amount=Decimal("60000"))
    return g, emp


def _loan(emp, installment, balance):
    return EmployeeLoan.objects.create(employee_id=emp.id, principal=Decimal(balance), installment=Decimal(installment),
                                       balance=Decimal(balance), number="LN-1", status=LoanStatus.ACTIVE.value)


def _line(slip, code):
    return next((l for l in slip.lines.all() if l.component_code == code), None)


def test_floor_defers_loan_to_min_net(synced, provision):
    tenant = provision(slug="flr1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000")
        loan = _loan(emp, "20000", "50000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "loan").amount == Decimal("10000.00") and slip.net == Decimal("50000.00")
        loan.refresh_from_db()
        assert loan.balance == Decimal("50000.0000")  # compute never writes the balance


def test_floor_prorated_for_partial_period(synced, provision):
    tenant = provision(slug="flr2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", hire=date(2026, 11, 16), proration="calendar_days")  # factor 15/30 = 0.5
        _loan(emp, "40000", "40000")
        slip = compute_payslip(emp.id, g, PS, PE)
        # effective floor = 50000 * 0.5 = 25000; loan collects 60000 - 25000 = 35000
        assert _line(slip, "loan").amount == Decimal("35000.00") and slip.net == Decimal("25000.00")


def test_floor_unreachable_when_earnings_below_floor(synced, provision):
    tenant = provision(slug="flr3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", deduction=("40000", False, 100))  # non-deferrable 40000
        _loan(emp, "10000", "10000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert slip.net == Decimal("20000.00")  # 60000 - 40000; loan deferred entirely
        assert _line(slip, "loan") is None


def test_deferrable_structure_deduction_defers_and_annotates(synced, provision):
    tenant = provision(slug="flr4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", deduction=("30000", True, 100))
        slip = compute_payslip(emp.id, g, PS, PE)
        line = _line(slip, "ded")
        assert line.amount == Decimal("10000.00") and slip.net == Decimal("50000.00")
        assert Decimal(line.resolved_config["deferred"]) == Decimal("20000.00")


def test_min_net_zero_matches_today(synced, provision):
    tenant = provision(slug="flr5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        _loan(emp, "10000", "50000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "loan").amount == Decimal("10000.00") and slip.net == Decimal("50000.00")


def test_pct_cap_and_floor_whichever_binds(synced, provision):
    tenant = provision(slug="flr6", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="40000", max_pct="0.50")  # cap 30000, floor_room 20000
        _loan(emp, "25000", "25000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "loan").amount == Decimal("20000.00") and slip.net == Decimal("40000.00")

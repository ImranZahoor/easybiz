from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Calendar, Employee, LeaveRequest, LeaveType
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _cal():
    Calendar.objects.update(is_default=False)
    return Calendar.objects.create(code="testcal", name="Test", is_default=True, weekend_days=[])  # 30 working days


def _setup():
    # `lop` is seeded by the payroll module on enable — reference it, don't recreate it.
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "52000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    StructureComponent.objects.create(structure=s, component_code="lop", order=1)
    return s


def _emp(hire=FROM, termination=None, no="E1"):
    return Employee.objects.create(employee_no=no, first_name=no, last_name="X", hire_date=hire, termination_date=termination)


def _salary(emp, structure, group):
    return EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=structure,
                                         pay_group=group, amount=Decimal("52000"))


def _group():
    return PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"))


def _unpaid(emp, start, end):
    lt, _ = LeaveType.objects.get_or_create(code="zlop", defaults={"name": "Unpaid", "paid": False})
    LeaveRequest.objects.create(employee=emp, leave_type=lt, start_date=start, end_date=end,
                                working_days=Decimal("1"), status="approved")


def test_lop_line_deducts_per_working_day(synced, provision):
    tenant = provision(slug="lop1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        _cal()
        s, g = _setup(), _group()
        emp = _emp()
        _salary(emp, s, g)
        _unpaid(emp, date(2026, 11, 10), date(2026, 11, 12))  # 3 working days (no weekends)
        slip = compute_payslip(emp.id, g, PS, PE)
        lop = next(l for l in slip.lines.all() if l.component_code == "lop")
        # 52000 / 30 working days * 3 = 5200.00
        assert lop.amount == (Decimal("52000") / 30 * 3).quantize(Decimal("0.01"))
        assert slip.net == slip.gross - lop.amount


def test_no_unpaid_leave_no_deduction(synced, provision):
    tenant = provision(slug="lop2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        _cal()
        s, g = _setup(), _group()
        emp = _emp()
        _salary(emp, s, g)
        slip = compute_payslip(emp.id, g, PS, PE)
        lop = next(l for l in slip.lines.all() if l.component_code == "lop")
        assert lop.amount == Decimal("0.00")


def test_full_month_unpaid_zeroes_net(synced, provision):
    tenant = provision(slug="lop3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        _cal()
        s, g = _setup(), _group()
        emp = _emp()
        _salary(emp, s, g)
        _unpaid(emp, PS, PE)  # whole period unpaid → lop_days capped at period working days
        slip = compute_payslip(emp.id, g, PS, PE)
        lop = next(l for l in slip.lines.all() if l.component_code == "lop")
        assert lop.amount == Decimal("52000.00") and slip.net == Decimal("0.00")


def test_net_floored_at_zero_when_lop_exceeds_prorated_earnings(synced, provision):
    tenant = provision(slug="lop5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        Calendar.objects.update(is_default=False)
        Calendar.objects.create(code="wk", name="Wk", is_default=True, weekend_days=[5, 6])  # ~21 working days
        # Prorated basic + a leaver employed only Nov 1–6 (factor 6/26), unpaid those working days.
        # LOP/day = salary/21 > earned/day = salary/26, so raw LOP exceeds prorated gross.
        PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                    config={"amount": "52000"}, prorated=True, effective_from=FROM)
        s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
        StructureComponent.objects.create(structure=s, component_code="basic", order=0)
        StructureComponent.objects.create(structure=s, component_code="lop", order=1)
        g = _group()
        emp = _emp(termination=date(2026, 11, 6), no="L")
        _salary(emp, s, g)
        _unpaid(emp, date(2026, 11, 2), date(2026, 11, 6))  # 5 working days, all in employment
        slip = compute_payslip(emp.id, g, PS, PE)
        lop = next(l for l in slip.lines.all() if l.component_code == "lop")
        assert slip.net == Decimal("0.00")  # floored, never negative
        assert lop.amount == slip.gross  # LOP capped at available earnings


def test_leaver_lop_clipped_to_employment(synced, provision):
    tenant = provision(slug="lop4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        _cal()
        s, g = _setup(), _group()
        emp = _emp(termination=date(2026, 11, 20), no="L")
        _salary(emp, s, g)
        _unpaid(emp, date(2026, 11, 18), date(2026, 11, 25))  # only 18,19,20 are in-employment → 3 days
        slip = compute_payslip(emp.id, g, PS, PE)
        lop = next(l for l in slip.lines.all() if l.component_code == "lop")
        assert lop.amount == (Decimal("52000") / 30 * 3).quantize(Decimal("0.01"))

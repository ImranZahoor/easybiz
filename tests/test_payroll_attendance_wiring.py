import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.hr.models import Calendar, Employee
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


class _StubWorkedTime:
    def __init__(self, approved_ot=0, absent=0, overtime=None):
        self._approved = Decimal(approved_ot)
        self._ot = Decimal(approved_ot if overtime is None else overtime)
        self._absent = Decimal(absent)

    def worked_days(self, *a):
        return Decimal(0)

    def worked_hours(self, *a):
        return Decimal(0)

    def overtime_hours(self, *a):
        return self._ot

    def approved_overtime_hours(self, *a):
        return self._approved

    def late_count(self, *a):
        return 0

    def unpaid_absence_days(self, *a):
        return self._absent


def _setup():
    Calendar.objects.update(is_default=False)
    Calendar.objects.create(code="full", name="Full", is_default=True, weekend_days=[])  # 30 working days in Nov
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "60000"}, effective_from=FROM)
    PayComponent.objects.create(code="overtime", name="Overtime", kind="earning", method="quantity_rate",
                                config={"rate": "100", "quantity_input": "ot_hours"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    for i, c in enumerate(["basic", "overtime", "lop"]):
        StructureComponent.objects.create(structure=s, component_code=c, order=i)
    g = PayGroup.objects.create(code="m", name="M", proration="calendar_days", hours_per_day=Decimal("8"))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g, amount=Decimal("60000"))
    return g, emp


def _line(slip, code):
    return next((l for l in slip.lines.all() if l.component_code == code), None)


def test_attendance_drives_overtime_and_absence_lop(synced, provision):
    tenant = provision(slug="paw1", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        g, emp = _setup()
        capabilities.register(WorkedTimeProvider, _StubWorkedTime(approved_ot=10, absent=2), "attendance", version="1.2.0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "overtime").amount == Decimal("1000.00")   # rate 100 × 10 approved OT hours
        assert _line(slip, "lop").amount == Decimal("4000.00")        # 60000/30 × 2 absent days


def test_stale_provider_version_is_ignored(synced, provision):
    # a provider older than the payroll floor (1.1.0, no approved_overtime_hours) must not be used —
    # payroll falls back to the no-attendance path rather than crashing every payslip.
    tenant = provision(slug="paw3", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        g, emp = _setup()
        capabilities.register(WorkedTimeProvider, _StubWorkedTime(approved_ot=10, absent=2), "attendance", version="1.1.0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "overtime").amount == Decimal("0.00") and _line(slip, "lop").amount == Decimal("0.00")


def test_no_attendance_leaves_pay_unchanged(synced, provision):
    tenant = provision(slug="paw2", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        g, emp = _setup()
        capabilities.register(WorkedTimeProvider, _StubWorkedTime(approved_ot=0, absent=0), "attendance", version="1.2.0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "overtime").amount == Decimal("0.00")
        assert _line(slip, "lop").amount == Decimal("0.00")


def test_only_approved_ot_pays(synced, provision):
    tenant = provision(slug="paw4", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        g, emp = _setup()
        # raw overtime 20h, but only 10h approved → pay the approved 10h, not the raw 20h
        capabilities.register(WorkedTimeProvider, _StubWorkedTime(approved_ot=10, overtime=20), "attendance", version="1.2.0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "overtime").amount == Decimal("1000.00")


def test_unapproved_ot_does_not_pay(synced, provision):
    tenant = provision(slug="paw5", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        g, emp = _setup()
        # 20h of overtime worked, none approved → no overtime pay
        capabilities.register(WorkedTimeProvider, _StubWorkedTime(approved_ot=0, overtime=20), "attendance", version="1.2.0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "overtime").amount == Decimal("0.00")

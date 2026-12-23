import uuid
from datetime import date, datetime, timezone

from django_tenants.utils import tenant_context

from easybiz.modules.attendance.enums import DayStatus, OvertimeStatus
from easybiz.modules.attendance.models import (
    AttendanceDay,
    Device,
    EmployeeOvertimePolicy,
    EmployeeShift,
    Punch,
    Shift,
)
from easybiz.modules.attendance.resolver import resolve_day
from easybiz.modules.hr.models import Calendar, Employee, Holiday

DAY = date(2026, 11, 2)  # a Monday


def _dt(h, m=0):
    return datetime(DAY.year, DAY.month, DAY.day, h, m, tzinfo=timezone.utc)


def _employee(eligible=False):
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
    if eligible:
        EmployeeOvertimePolicy.objects.create(employee_id=emp.id, eligible=True)
    return emp


def _eight_hour_shift():
    shift = Shift.objects.create(code="day", name="Day", start_time="09:00", end_time="17:00", expected_minutes=480)
    return shift


def _punch(emp_id, device_id, direction, when):
    Punch.objects.create(device_id=device_id, employee_ref="x", employee_id=emp_id, punched_at=when,
                         direction=direction, source_key=f"{emp_id}:{direction}:{when.isoformat()}")


def _work(emp_id, device_id, out_hour):
    Punch.objects.filter(employee_id=emp_id).delete()
    _punch(emp_id, device_id, "in", _dt(9))
    _punch(emp_id, device_id, "out", _dt(out_hour))


def test_eligible_overtime_is_pending(synced, provision):
    tenant = provision(slug="otr1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = _employee(eligible=True)
        shift = _eight_hour_shift()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=shift.id, effective_from=date(2020, 1, 1))
        device = Device.objects.create(code="d1", name="D1")
        _work(emp.id, device.id, 19)  # 09:00–19:00 = 600 worked, 120 over an 8h shift
        day = resolve_day(emp.id, DAY)
        assert day.overtime_minutes == 120
        assert day.overtime_status == OvertimeStatus.PENDING


def test_ineligible_overtime_is_none(synced, provision):
    tenant = provision(slug="otr2", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = _employee(eligible=False)  # default not eligible
        shift = _eight_hour_shift()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=shift.id, effective_from=date(2020, 1, 1))
        device = Device.objects.create(code="d1", name="D1")
        _work(emp.id, device.id, 19)
        day = resolve_day(emp.id, DAY)
        assert day.overtime_minutes == 120
        assert day.overtime_status == OvertimeStatus.NONE


def test_rest_day_worked_is_all_overtime(synced, provision):
    tenant = provision(slug="otr3", modules=("hr", "attendance"))
    with tenant_context(tenant):
        cal = Calendar.objects.filter(is_default=True).first() or Calendar.objects.create(
            code="std", name="Std", is_default=True, weekend_days=[5, 6])
        Holiday.objects.create(calendar=cal, date=DAY, name="Founders Day")
        emp = _employee(eligible=True)  # no shift assigned
        device = Device.objects.create(code="d1", name="D1")
        _work(emp.id, device.id, 14)  # 09:00–14:00 = 300 worked on a holiday
        day = resolve_day(emp.id, DAY)
        assert day.overtime_minutes == 300  # all worked time is overtime
        assert day.late_minutes == 0 and day.early_leave_minutes == 0 and day.short_minutes == 0
        assert day.status == DayStatus.PRESENT
        assert day.overtime_status == OvertimeStatus.PENDING


def test_reresolve_preserves_approved_when_overtime_unchanged(synced, provision):
    tenant = provision(slug="otr4", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = _employee(eligible=True)
        shift = _eight_hour_shift()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=shift.id, effective_from=date(2020, 1, 1))
        device = Device.objects.create(code="d1", name="D1")
        _work(emp.id, device.id, 19)
        resolve_day(emp.id, DAY)
        approver = uuid.uuid4()
        AttendanceDay.objects.filter(employee_id=emp.id, work_date=DAY).update(
            overtime_status=OvertimeStatus.APPROVED.value, approved_overtime_minutes=120,
            decided_overtime_minutes=120, approved_by=approver)

        day = resolve_day(emp.id, DAY)  # re-resolve with identical punches
        assert day.overtime_status == OvertimeStatus.APPROVED
        assert day.approved_overtime_minutes == 120
        assert day.approved_by == approver


def test_reresolve_reopens_when_overtime_changes(synced, provision):
    tenant = provision(slug="otr5", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = _employee(eligible=True)
        shift = _eight_hour_shift()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=shift.id, effective_from=date(2020, 1, 1))
        device = Device.objects.create(code="d1", name="D1")
        _work(emp.id, device.id, 19)
        resolve_day(emp.id, DAY)
        AttendanceDay.objects.filter(employee_id=emp.id, work_date=DAY).update(
            overtime_status=OvertimeStatus.APPROVED.value, approved_overtime_minutes=120,
            decided_overtime_minutes=120, approved_by=uuid.uuid4())

        _work(emp.id, device.id, 20)  # now 660 worked → 180 overtime, no longer the decided amount
        day = resolve_day(emp.id, DAY)
        assert day.overtime_minutes == 180
        assert day.overtime_status == OvertimeStatus.PENDING
        assert day.approved_overtime_minutes == 0
        assert day.decided_overtime_minutes == 0
        assert day.approved_by is None


def test_finalized_day_untouched(synced, provision):
    tenant = provision(slug="otr6", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = _employee(eligible=True)
        AttendanceDay.objects.create(
            employee_id=emp.id, work_date=DAY, finalized=True, overtime_minutes=120,
            overtime_status=OvertimeStatus.APPROVED.value, approved_overtime_minutes=120,
            decided_overtime_minutes=120)
        day = resolve_day(emp.id, DAY)
        assert day.finalized is True
        assert day.overtime_status == OvertimeStatus.APPROVED
        assert day.approved_overtime_minutes == 120

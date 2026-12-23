import uuid
from datetime import date, datetime, time, timezone

from django_tenants.utils import tenant_context

from easybiz.modules.attendance.enums import DayStatus, DaySource, PunchDirection
from easybiz.modules.attendance.models import AttendanceDay, EmployeeShift, Punch, Shift
from easybiz.modules.attendance.resolver import resolve_day

DAY = date(2026, 11, 2)


def _punch(emp, h, m, direction, key):
    Punch.objects.create(device_id=uuid.uuid4(), employee_ref="x", employee_id=emp,
                         punched_at=datetime(2026, 11, 2, h, m, tzinfo=timezone.utc),
                         direction=direction, source_key=key)


def _day_shift(emp, **over):
    s = Shift.objects.create(code="day", name="Day", start_time=time(9, 0), end_time=time(17, 0),
                             expected_minutes=480, break_minutes=0, grace_in_minutes=10,
                             grace_out_minutes=10, min_overtime_minutes=30, **over)
    EmployeeShift.objects.create(employee_id=emp, shift_id=s.id, effective_from=date(2026, 1, 1))
    return s


def test_present_day_late_and_short(synced, provision):
    tenant = provision(slug="rs1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day_shift(emp)
        _punch(emp, 9, 30, PunchDirection.IN.value, "k1")   # 30 min after 09:00 (grace 10) -> 20 late
        _punch(emp, 16, 0, PunchDirection.OUT.value, "k2")  # worked 6.5h = 390 min; short 90
        day = resolve_day(emp, DAY)
        assert day.status == DayStatus.PRESENT and day.worked_minutes == 390
        assert day.late_minutes == 20 and day.short_minutes == 90 and day.overtime_minutes == 0


def test_overtime_past_floor(synced, provision):
    tenant = provision(slug="rs2", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day_shift(emp)
        _punch(emp, 9, 0, PunchDirection.IN.value, "k1")
        _punch(emp, 18, 0, PunchDirection.OUT.value, "k2")  # 540 worked; expected 480, floor 30 -> OT 30
        day = resolve_day(emp, DAY)
        assert day.worked_minutes == 540 and day.overtime_minutes == 30


def test_missing_out_is_partial(synced, provision):
    tenant = provision(slug="rs3", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day_shift(emp)
        _punch(emp, 9, 0, PunchDirection.IN.value, "k1")  # no out
        day = resolve_day(emp, DAY)
        assert day.status == DayStatus.PARTIAL and day.worked_minutes == 0


def test_absent_without_calendar(synced, provision):
    tenant = provision(slug="rs4", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day_shift(emp)  # no punches
        day = resolve_day(emp, DAY)
        assert day.status == DayStatus.ABSENT and day.worked_minutes == 0


def test_hours_only_without_shift(synced, provision):
    tenant = provision(slug="rs5", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _punch(emp, 9, 0, PunchDirection.IN.value, "k1")
        _punch(emp, 17, 0, PunchDirection.OUT.value, "k2")
        day = resolve_day(emp, DAY)
        assert day.worked_minutes == 480 and day.late_minutes == 0 and day.short_minutes == 0


def test_unknown_direction_alternates(synced, provision):
    tenant = provision(slug="rs6", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _punch(emp, 9, 0, PunchDirection.UNKNOWN.value, "k1")
        _punch(emp, 12, 0, PunchDirection.UNKNOWN.value, "k2")
        day = resolve_day(emp, DAY)
        assert day.worked_minutes == 180


def test_finalized_day_not_overwritten(synced, provision):
    tenant = provision(slug="rs7", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        AttendanceDay.objects.create(employee_id=emp, work_date=DAY, worked_minutes=999,
                                     status=DayStatus.PRESENT.value, source=DaySource.REGULARIZED.value,
                                     finalized=True)
        _punch(emp, 9, 0, PunchDirection.IN.value, "k1")
        _punch(emp, 17, 0, PunchDirection.OUT.value, "k2")
        day = resolve_day(emp, DAY)
        assert day.worked_minutes == 999  # untouched


def test_crosses_midnight_shift(synced, provision):
    tenant = provision(slug="rs9", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        s = Shift.objects.create(code="night", name="Night", start_time=time(22, 0), end_time=time(6, 0),
                                 crosses_midnight=True, expected_minutes=480, break_minutes=0)
        EmployeeShift.objects.create(employee_id=emp, shift_id=s.id, effective_from=date(2026, 1, 1))
        Punch.objects.create(device_id=uuid.uuid4(), employee_ref="x", employee_id=emp,
                             punched_at=datetime(2026, 11, 2, 22, 0, tzinfo=timezone.utc),
                             direction=PunchDirection.IN.value, source_key="n1")
        Punch.objects.create(device_id=uuid.uuid4(), employee_ref="x", employee_id=emp,
                             punched_at=datetime(2026, 11, 3, 6, 0, tzinfo=timezone.utc),
                             direction=PunchDirection.OUT.value, source_key="n2")
        day = resolve_day(emp, DAY)
        assert day.worked_minutes == 480 and day.status == DayStatus.PRESENT


def test_holiday_status_via_calendar(synced, provision):
    from easybiz.modules.hr.models import Calendar, Holiday
    tenant = provision(slug="rs10", modules=("hr", "attendance"))
    with tenant_context(tenant):
        Calendar.objects.update(is_default=False)
        cal = Calendar.objects.create(code="std", name="Std", is_default=True, weekend_days=[5, 6])
        Holiday.objects.create(calendar=cal, date=DAY)
        emp = uuid.uuid4()
        day = resolve_day(emp, DAY)  # no punches, a holiday
        assert day.status == DayStatus.HOLIDAY


def test_reresolve_idempotent(synced, provision):
    tenant = provision(slug="rs8", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day_shift(emp)
        _punch(emp, 9, 0, PunchDirection.IN.value, "k1")
        _punch(emp, 17, 0, PunchDirection.OUT.value, "k2")
        resolve_day(emp, DAY)
        resolve_day(emp, DAY)
        assert AttendanceDay.objects.filter(employee_id=emp, work_date=DAY).count() == 1

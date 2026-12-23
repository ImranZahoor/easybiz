import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import commands, queries
from easybiz.modules.attendance.enums import DayStatus, DaySource, OvertimeStatus
from easybiz.modules.attendance.models import (
    AttendanceDay,
    EmployeeOvertimePolicy,
    EmployeeShift,
    Shift,
)
from easybiz.modules.attendance.types import DayEditIn


def test_edit_recomputes_status_and_counts(synced, provision):
    tenant = provision(slug="ed1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        day = AttendanceDay.objects.create(employee_id=emp, work_date=date(2026, 11, 2),
                                           status=DayStatus.ABSENT.value, worked_minutes=0)
        commands.edit_day(day.id, DayEditIn(first_in=None, last_out=None, worked_minutes=480), uuid.uuid4())
        day.refresh_from_db()
        assert day.status == DayStatus.PRESENT and day.worked_minutes == 480
        assert day.source == DaySource.MANUAL and day.finalized is True
        # capability + status now agree (worked day is counted and not labelled absent)
        assert queries.worked_days(emp, date(2026, 11, 1), date(2026, 11, 30)) == 1


def test_edit_down_clears_stale_approval(synced, provision):
    # an edit that removes the overtime must not leave an approved amount payroll would still pay
    tenant = provision(slug="ed2", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        day = AttendanceDay.objects.create(
            employee_id=emp, work_date=date(2026, 11, 2), status=DayStatus.PRESENT.value,
            worked_minutes=600, overtime_minutes=60, overtime_status=OvertimeStatus.APPROVED.value,
            approved_overtime_minutes=60, decided_overtime_minutes=60, approved_by=uuid.uuid4())
        commands.edit_day(day.id, DayEditIn(first_in=None, last_out=None, worked_minutes=300), uuid.uuid4())
        day.refresh_from_db()
        assert day.overtime_minutes == 0  # no shift → no overtime
        assert day.overtime_status == OvertimeStatus.NONE
        assert day.approved_overtime_minutes == 0
        assert queries.approved_overtime_hours(emp, date(2026, 11, 1), date(2026, 11, 30)) == Decimal(0)


def test_edit_creating_overtime_opens_pending(synced, provision):
    # an edit that introduces overtime on an undecided day must open it for approval, not strand it
    tenant = provision(slug="ed3", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        EmployeeOvertimePolicy.objects.create(employee_id=emp, eligible=True)
        shift = Shift.objects.create(code="day", name="Day", start_time="09:00", end_time="17:00", expected_minutes=480)
        EmployeeShift.objects.create(employee_id=emp, shift_id=shift.id, effective_from=date(2020, 1, 1))
        day = AttendanceDay.objects.create(employee_id=emp, work_date=date(2026, 11, 2),
                                           status=DayStatus.ABSENT.value, worked_minutes=0)
        commands.edit_day(day.id, DayEditIn(first_in=None, last_out=None, worked_minutes=600), uuid.uuid4())
        day.refresh_from_db()
        assert day.overtime_minutes == 120  # 600 − 480 expected
        assert day.overtime_status == OvertimeStatus.PENDING

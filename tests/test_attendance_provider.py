import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.attendance.enums import DayStatus, OvertimeStatus
from easybiz.modules.attendance.models import AttendanceDay

START, END = date(2026, 11, 1), date(2026, 11, 30)


def _day(emp, d, worked, ot=0, late=0, status=DayStatus.PRESENT.value,
         ot_status=OvertimeStatus.NONE.value, approved_ot=0):
    AttendanceDay.objects.create(employee_id=emp, work_date=d, worked_minutes=worked,
                                 overtime_minutes=ot, late_minutes=late, status=status,
                                 overtime_status=ot_status, approved_overtime_minutes=approved_ot)


def test_worked_time_aggregates(synced, provision):
    tenant = provision(slug="wp1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day(emp, date(2026, 11, 2), 480, ot=0, late=15)
        _day(emp, date(2026, 11, 3), 540, ot=60, late=0)
        _day(emp, date(2026, 11, 4), 0, status=DayStatus.ABSENT.value)
        p = capabilities.get(WorkedTimeProvider)
        assert p.worked_days(emp, START, END) == Decimal(2)
        assert p.worked_hours(emp, START, END) == Decimal("17")       # (480+540)/60
        assert p.overtime_hours(emp, START, END) == Decimal("1")      # 60/60
        assert p.late_count(emp, START, END) == 1
        assert p.unpaid_absence_days(emp, START, END) == Decimal(1)  # the one ABSENT day


def test_approved_overtime_hours_counts_only_approved(synced, provision):
    tenant = provision(slug="wp2", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _day(emp, date(2026, 11, 2), 600, ot=120, ot_status=OvertimeStatus.APPROVED.value, approved_ot=120)
        _day(emp, date(2026, 11, 3), 600, ot=120, ot_status=OvertimeStatus.PENDING.value, approved_ot=0)
        p = capabilities.get(WorkedTimeProvider, range=">=1.2.0")
        assert p.approved_overtime_hours(emp, START, END) == Decimal("2")  # only the approved 120 min

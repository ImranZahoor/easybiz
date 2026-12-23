import uuid
from datetime import date, datetime, timezone

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import commands
from easybiz.modules.attendance.enums import DaySource
from easybiz.modules.attendance.models import AttendanceDay, Punch

DAY = date(2026, 11, 5)
ACTOR = uuid.uuid4()


def _rec(emp, in_h, out_h):
    return commands.record_attendance(
        employee_id=emp, work_date=DAY,
        first_in=datetime(2026, 11, 5, in_h, 0, tzinfo=timezone.utc),
        last_out=datetime(2026, 11, 5, out_h, 0, tzinfo=timezone.utc), actor_id=ACTOR)


def test_manual_entry_creates_resolved_day(synced, provision):
    tenant = provision(slug="man1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        day = _rec(emp, 9, 17)
        assert day.worked_minutes == 480 and day.source == DaySource.MANUAL
        assert Punch.objects.filter(employee_id=emp).count() == 2


def test_manual_entry_is_correctable(synced, provision):
    tenant = provision(slug="man2", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        _rec(emp, 9, 17)
        _rec(emp, 10, 17)  # corrected arrival
        day = AttendanceDay.objects.get(employee_id=emp, work_date=DAY)
        assert day.worked_minutes == 420  # 7h, not stacked on top of the first entry
        assert Punch.objects.filter(employee_id=emp).count() == 2  # replaced, not appended

import uuid
from datetime import date

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import commands, queries
from easybiz.modules.attendance.enums import DayStatus, DaySource
from easybiz.modules.attendance.models import AttendanceDay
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

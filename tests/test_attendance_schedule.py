import uuid
from datetime import date, time

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import queries
from easybiz.modules.attendance.models import EmployeeShift, RosterEntry, Shift


def _shift(code):
    return Shift.objects.create(code=code, name=code, start_time=time(9, 0), end_time=time(17, 0),
                                expected_minutes=480, break_minutes=0)


def test_shift_for_prefers_roster_then_default(synced, provision):
    tenant = provision(slug="sc1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        day_shift = _shift("day")
        night_shift = _shift("night")
        # effective default = day
        EmployeeShift.objects.create(employee_id=emp, shift_id=day_shift.id, effective_from=date(2026, 1, 1))
        assert queries.shift_for(emp, date(2026, 11, 2)).id == day_shift.id
        # per-date roster override = night
        RosterEntry.objects.create(employee_id=emp, work_date=date(2026, 11, 2), shift_id=night_shift.id)
        assert queries.shift_for(emp, date(2026, 11, 2)).id == night_shift.id


def test_shift_for_none_when_unscheduled(synced, provision):
    tenant = provision(slug="sc2", modules=("attendance",))
    with tenant_context(tenant):
        assert queries.shift_for(uuid.uuid4(), date(2026, 11, 2)) is None

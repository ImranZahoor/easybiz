import json
from datetime import date

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.attendance import queries
from easybiz.modules.attendance.models import EmployeeShift, RosterEntry, Shift
from easybiz.modules.hr.models import Employee


def _shifts():
    day = Shift.objects.create(code="day", name="Day 9-5", start_time="09:00", end_time="17:00")
    night = Shift.objects.create(code="night", name="Night 9-5", start_time="21:00", end_time="05:00")
    return day, night


def test_schedule_resolves_override_default_and_off(synced, provision):
    tenant = provision(slug="sch1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=day.id, effective_from=date(2026, 11, 2))
        RosterEntry.objects.create(employee_id=emp.id, work_date=date(2026, 11, 3), shift_id=night.id)
        sched = {r["work_date"]: r for r in queries.schedule_for(emp.id, date(2026, 11, 1), date(2026, 11, 3))}
        assert sched[date(2026, 11, 1)]["source"] == "off"                      # before the default's effective_from
        assert sched[date(2026, 11, 2)]["source"] == "default" and sched[date(2026, 11, 2)]["shift"].code == "day"
        assert sched[date(2026, 11, 3)]["source"] == "roster" and sched[date(2026, 11, 3)]["shift"].code == "night"


def test_my_schedule_shows_only_own(synced, provision):
    provision(slug="sch2", modules=("hr", "attendance"))
    tenant = Tenant.objects.get(slug="sch2")
    with tenant_context(tenant):
        u = users.create_user("worker@sch2.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, ["hr_employee"])
        mine = Employee.objects.create(employee_no="E1", first_name="Me", last_name="X",
                                       hire_date=date(2020, 1, 1), user_id=u.id)
        other = Employee.objects.create(employee_no="E2", first_name="Other", last_name="Y", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        RosterEntry.objects.create(employee_id=mine.id, work_date=date(2026, 11, 3), shift_id=day.id)
        RosterEntry.objects.create(employee_id=other.id, work_date=date(2026, 11, 3), shift_id=night.id)
        token = encode_tenant_token(u.id, tenant.schema_name)
    kw = {"HTTP_HOST": "sch2.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    rows = Client().get("/api/attendance/my-schedule?start=2026-11-03&end=2026-11-03", **kw).json()
    assert len(rows) == 1 and rows[0]["shift_code"] == "day"  # own roster (day), never the other's (night)


def test_schedule_endpoints_gated(synced, provision):
    provision(slug="sch3", modules=("hr", "attendance"))
    tenant = Tenant.objects.get(slug="sch3")
    with tenant_context(tenant):
        u = users.create_user("limited@sch3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        token = encode_tenant_token(u.id, tenant.schema_name)
    kw = {"HTTP_HOST": "sch3.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    assert Client().get("/api/attendance/my-schedule?start=2026-11-01&end=2026-11-02", **kw).status_code == 403
    assert Client().get("/api/attendance/schedule?employee_id=%s&start=2026-11-01&end=2026-11-02"
                        % "00000000-0000-0000-0000-000000000000", **kw).status_code == 403

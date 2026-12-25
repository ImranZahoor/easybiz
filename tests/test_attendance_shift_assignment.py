import json
from datetime import date

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.attendance import queries
from easybiz.modules.attendance.models import EmployeeShift, Shift
from easybiz.modules.hr.models import Employee


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "attendance"))
    return Client().post("/api/auth/login",
                         data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = json.dumps(body)
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _shifts():
    return (Shift.objects.create(code="day", name="Day 9-5", start_time="09:00", end_time="17:00"),
            Shift.objects.create(code="night", name="Night", start_time="21:00", end_time="05:00"))


def test_assignment_history_newest_first(synced, provision):
    tenant = provision(slug="sa1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=day.id, effective_from=date(2026, 1, 1))
        EmployeeShift.objects.create(employee_id=emp.id, shift_id=night.id, effective_from=date(2026, 6, 1))
        hist = queries.employee_shifts(emp.id)
        assert [h["row"].effective_from for h in hist] == [date(2026, 6, 1), date(2026, 1, 1)]
        assert hist[0]["shift"].code == "night"


def test_assign_change_and_duplicate_rejected(synced, provision):
    token = _owner(provision, "sa2")
    tenant = Tenant.objects.get(slug="sa2")
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        emp_id, day_id, night_id = str(emp.id), str(day.id), str(night.id)
    base = {"employee_id": emp_id, "effective_to": None}
    assert _req("post", "/api/attendance/employee-shifts", token, "sa2",
                {**base, "shift_id": day_id, "effective_from": "2026-01-01"}).status_code == 201
    assert _req("post", "/api/attendance/employee-shifts", token, "sa2",
                {**base, "shift_id": night_id, "effective_from": "2026-06-01"}).status_code == 201
    dup = _req("post", "/api/attendance/employee-shifts", token, "sa2",
               {**base, "shift_id": day_id, "effective_from": "2026-01-01"})
    assert dup.status_code == 409
    rows = _req("get", f"/api/attendance/employee-shifts?employee_id={emp_id}", token, "sa2").json()
    assert len(rows) == 2 and rows[0]["shift_code"] == "night" and rows[0]["effective_from"] == "2026-06-01"
    # edit then delete the older assignment
    old = rows[1]["id"]
    assert _req("put", f"/api/attendance/employee-shifts/{old}", token, "sa2",
                {**base, "shift_id": night_id, "effective_from": "2026-01-01"}).json()["shift_code"] == "night"
    assert _req("delete", f"/api/attendance/employee-shifts/{old}", token, "sa2").status_code == 200
    rows = _req("get", f"/api/attendance/employee-shifts?employee_id={emp_id}", token, "sa2").json()
    assert len(rows) == 1


def test_assigning_new_shift_closes_previous(synced, provision):
    tenant = provision(slug="sa5", modules=("hr", "attendance"))
    with tenant_context(tenant):
        from easybiz.modules.attendance import commands
        from easybiz.modules.attendance.types import EmployeeShiftIn
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        commands.set_employee_shift(EmployeeShiftIn(employee_id=emp.id, shift_id=day.id, effective_from=date(2026, 1, 1)))
        commands.set_employee_shift(EmployeeShiftIn(employee_id=emp.id, shift_id=night.id, effective_from=date(2026, 6, 1)))
        hist = queries.employee_shifts(emp.id)
        # the newer one is open; the previous one auto-closed the day before the new one starts
        assert hist[0]["row"].effective_from == date(2026, 6, 1) and hist[0]["row"].effective_to is None
        assert hist[1]["row"].effective_from == date(2026, 1, 1) and hist[1]["row"].effective_to == date(2026, 5, 31)


def test_my_shifts_shows_only_own(synced, provision):
    provision(slug="sa3", modules=("hr", "attendance"))
    tenant = Tenant.objects.get(slug="sa3")
    with tenant_context(tenant):
        u = users.create_user("worker@sa3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, ["hr_employee"])
        mine = Employee.objects.create(employee_no="E1", first_name="Me", last_name="X",
                                       hire_date=date(2020, 1, 1), user_id=u.id)
        other = Employee.objects.create(employee_no="E2", first_name="O", last_name="Y", hire_date=date(2020, 1, 1))
        day, night = _shifts()
        EmployeeShift.objects.create(employee_id=mine.id, shift_id=day.id, effective_from=date(2026, 1, 1))
        EmployeeShift.objects.create(employee_id=other.id, shift_id=night.id, effective_from=date(2026, 1, 1))
        token = encode_tenant_token(u.id, tenant.schema_name)
    rows = _req("get", "/api/attendance/my-shifts", token, "sa3").json()
    assert len(rows) == 1 and rows[0]["shift_code"] == "day"  # own only, never the other's


def test_shift_endpoints_gated(synced, provision):
    provision(slug="sa4", modules=("hr", "attendance"))
    tenant = Tenant.objects.get(slug="sa4")
    with tenant_context(tenant):
        u = users.create_user("limited@sa4.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        token = encode_tenant_token(u.id, tenant.schema_name)
    assert _req("get", "/api/attendance/my-shifts", token, "sa4").status_code == 403
    assert _req("get", "/api/attendance/employee-shifts?employee_id=%s" % "00000000-0000-0000-0000-000000000000",
                token, "sa4").status_code == 403

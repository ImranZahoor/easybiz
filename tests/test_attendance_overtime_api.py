import json
import uuid
from datetime import date

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.attendance.enums import OvertimeStatus
from easybiz.modules.attendance.models import AttendanceDay, DepartmentOvertimePolicy
from easybiz.modules.hr.models import Employee

DAY = date(2026, 11, 2)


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


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return u.id, encode_tenant_token(u.id, tenant.schema_name)


def _pending_day(emp_id, minutes=120):
    return AttendanceDay.objects.create(employee_id=emp_id, work_date=DAY, overtime_minutes=minutes,
                                        overtime_status=OvertimeStatus.PENDING.value)


def test_list_overtime_returns_ot_days(synced, provision):
    token = _owner(provision, "ota1")
    tenant = Tenant.objects.get(slug="ota1")
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        _pending_day(emp.id)
    rows = _req("get", "/api/attendance/overtime?status=pending", token, "ota1").json()
    assert len(rows) == 1 and rows[0]["overtime_status"] == "pending" and rows[0]["overtime_minutes"] == 120


def test_manager_can_approve_report_via_api(synced, provision):
    _owner(provision, "ota2")
    tenant = Tenant.objects.get(slug="ota2")
    with tenant_context(tenant):
        iam.create_role(tenant, "ot_reader", ["attendance.overtime.read"])
    mgr_uid, mgr_token = _token(tenant, "mgr@ota2.test", ["ot_reader"])  # read only, no approve perm
    with tenant_context(tenant):
        mgr = Employee.objects.create(employee_no="M1", first_name="M", last_name="G",
                                      hire_date=date(2020, 1, 1), user_id=mgr_uid)
        rpt = Employee.objects.create(employee_no="R1", first_name="R", last_name="P",
                                      hire_date=date(2020, 1, 1), manager_id=mgr.id, user_id=uuid.uuid4())
        day = _pending_day(rpt.id)
    r = _req("post", "/api/attendance/overtime/approve", mgr_token, "ota2", {"day_ids": [str(day.id)]})
    assert r.status_code == 200 and len(r.json()) == 1
    with tenant_context(tenant):
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.APPROVED and day.approved_overtime_minutes == 120


def test_eligibility_overview_set_and_clear(synced, provision):
    token = _owner(provision, "ota3")
    tenant = Tenant.objects.get(slug="ota3")
    org = str(uuid.uuid4())
    assert _req("put", "/api/attendance/overtime/eligibility", token, "ota3",
                {"level": "department", "key": org, "eligible": True}).status_code == 200
    assert _req("put", "/api/attendance/overtime/eligibility", token, "ota3",
                {"level": "grade", "key": "manager", "eligible": False}).status_code == 200
    overview = _req("get", "/api/attendance/overtime/eligibility", token, "ota3").json()
    assert overview["departments"] == [{"key": org, "eligible": True}]
    assert overview["grades"] == [{"key": "manager", "eligible": False}]
    with tenant_context(tenant):
        assert DepartmentOvertimePolicy.objects.get(org_unit_id=org).eligible is True
    # clear (inherit) by sending eligible=null
    _req("put", "/api/attendance/overtime/eligibility", token, "ota3", {"level": "grade", "key": "manager", "eligible": None})
    assert _req("get", "/api/attendance/overtime/eligibility", token, "ota3").json()["grades"] == []


def test_overtime_requires_permission(synced, provision):
    _owner(provision, "ota4")
    tenant = Tenant.objects.get(slug="ota4")
    _, tok = _token(tenant, "limited@ota4.test", [])
    r = _req("get", "/api/attendance/overtime", tok, "ota4")
    assert r.status_code == 403

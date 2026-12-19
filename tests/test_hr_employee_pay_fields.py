from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.events.models import OutboxEvent
from easybiz.core.kernel import capabilities
from easybiz.modules.hr import commands
from easybiz.modules.hr.enums import LeaveStatus
from easybiz.modules.hr.models import Employee, LeaveRequest, LeaveType
from tests.test_hr_positions_api import _get, _patch, _post, _setup


def _body(**over):
    body = {"employee_no": "E-001", "first_name": "Ada", "last_name": "Lovelace", "hire_date": "2026-01-15"}
    body.update(over)
    return body


def test_create_persists_pay_fields(synced, provision):
    _, owner = _setup(provision, "pf1")
    created = _post(
        "/api/hr/employees",
        owner,
        _body(worker_type="daily_wage", work_province="Punjab", national_id="35202-1234567-1"),
        slug="pf1",
    ).json()
    fetched = _get(f"/api/hr/employees/{created['id']}", owner, slug="pf1").json()
    assert fetched["worker_type"] == "daily_wage"
    assert fetched["work_province"] == "Punjab"


def test_invalid_worker_type_rejected(synced, provision):
    _, owner = _setup(provision, "pfwt")
    r = _post("/api/hr/employees", owner, _body(worker_type="banana"), slug="pfwt")
    assert r.status_code == 422


def test_provider_exposes_new_fields(synced, provision):
    tenant, owner = _setup(provision, "pf2")
    eid = _post("/api/hr/employees", owner, _body(worker_type="contractor"), slug="pf2").json()["id"]
    with tenant_context(tenant):
        info = capabilities.get(EmployeeProvider).get(eid)
        assert info.worker_type == "contractor"
        assert info.grade is None  # no position set
        assert info.work_province == ""
        assert info.contractor_id is None


def test_national_id_change_publishes_event_once(synced, provision):
    tenant, owner = _setup(provision, "pf3")
    eid = _post("/api/hr/employees", owner, _body(), slug="pf3").json()["id"]
    with tenant_context(tenant):
        base = OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count()
    _patch(f"/api/hr/employees/{eid}", owner, {"national_id": "X-1"}, slug="pf3")
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count() == base + 1


def test_unrelated_edit_and_noop_national_id_publish_nothing(synced, provision):
    tenant, owner = _setup(provision, "pf4")
    eid = _post("/api/hr/employees", owner, _body(national_id="SAME"), slug="pf4").json()["id"]
    with tenant_context(tenant):
        base = OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count()
    _patch(f"/api/hr/employees/{eid}", owner, {"last_name": "King"}, slug="pf4")  # unrelated
    _patch(f"/api/hr/employees/{eid}", owner, {"national_id": "SAME"}, slug="pf4")  # unchanged
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count() == base


def _emp_and_type(tenant):
    with tenant_context(tenant):
        emp = Employee.objects.create(
            employee_no="LC-1", first_name="Sam", last_name="Lee", hire_date=date(2026, 1, 1)
        )
        lt = LeaveType.objects.create(code="ANNUAL", name="Annual", paid=True, accrual_rate=Decimal("0"))
        return emp, lt


def test_cancel_approved_leave_publishes_event_and_credits(synced, provision):
    tenant, _ = _setup(provision, "pf5")
    emp, lt = _emp_and_type(tenant)
    with tenant_context(tenant):
        req = LeaveRequest.objects.create(
            employee=emp, leave_type=lt, start_date=date(2026, 6, 1), end_date=date(2026, 6, 2),
            working_days=Decimal("2"), status=LeaveStatus.APPROVED.value,
        )
        commands.cancel_leave(req.id, actor_id=None)
        ev = OutboxEvent.objects.filter(name="hr.leave.cancelled", payload__request_id=str(req.id)).first()
        assert ev is not None and ev.payload["prior_status"] == "approved"
        bal = commands._balance_for(emp.id, lt.id, 2026)
        assert bal.balance == Decimal("2")  # credited back


def test_cancel_pending_leave_publishes_with_prior_status(synced, provision):
    tenant, _ = _setup(provision, "pf6")
    emp, lt = _emp_and_type(tenant)
    with tenant_context(tenant):
        req = LeaveRequest.objects.create(
            employee=emp, leave_type=lt, start_date=date(2026, 6, 1), end_date=date(2026, 6, 2),
            working_days=Decimal("2"), status=LeaveStatus.PENDING.value,
        )
        commands.cancel_leave(req.id, actor_id=None)
        ev = OutboxEvent.objects.filter(name="hr.leave.cancelled", payload__request_id=str(req.id)).first()
        assert ev is not None and ev.payload["prior_status"] == "pending"

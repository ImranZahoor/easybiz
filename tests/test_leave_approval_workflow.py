from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr import commands
from easybiz.modules.hr.commands import HrError
from easybiz.modules.hr.enums import LeaveStatus
from easybiz.modules.hr.models import Employee, LeaveBalance, LeaveRequest, LeaveType
from easybiz.modules.hr.types import LeaveRequestIn


def _emp(tenant, employee_no, user_id=None, manager_id=None):
    return Employee.objects.create(
        employee_no=employee_no, first_name=employee_no, last_name="X",
        hire_date=date(2026, 1, 1), user_id=user_id, manager_id=manager_id,
    )


def _leave_type(code="annual2", **over):
    body = dict(code=code, name="Annual", paid=True, requires_approval=True,
                accrual_period="none", allow_negative=False)
    body.update(over)
    return LeaveType.objects.create(**body)


def _request(employee, code):
    return commands.create_leave(
        LeaveRequestIn(leave_type_code=code, start_date=date(2026, 11, 3),
                       end_date=date(2026, 11, 3), employee_id=employee.id),
        actor_id=employee.user_id,
    )


def _pending_task(leave_id):
    req = ApprovalRequest.objects.get(entity_type="hr.leave", entity_id=leave_id)
    return req, req.tasks.get(status="pending")


def test_create_opens_workflow_to_manager(synced, provision):
    tenant = provision(slug="lw1", modules=("hr",))
    with tenant_context(tenant):
        mgr_u = users.create_user("m@lw1.test", tenant, password="change-me-now")
        emp_u = users.create_user("e@lw1.test", tenant, password="change-me-now")
        mgr = _emp(tenant, "M", user_id=mgr_u.id)
        emp = _emp(tenant, "E", user_id=emp_u.id, manager_id=mgr.id)
        lt = _leave_type()
        LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("10"))
        out = _request(emp, lt.code)
        req, task = _pending_task(out.id)
        assert task.assignee_id == mgr_u.id and req.context["leave_type_code"] == lt.code
        assert req.context["employee_name"] == "E X"  # display field for the review row


def test_approve_debits_balance_and_publishes_event(synced, provision):
    tenant = provision(slug="lw2", modules=("hr",))
    with tenant_context(tenant):
        mgr_u = users.create_user("m@lw2.test", tenant, password="change-me-now")
        emp_u = users.create_user("e@lw2.test", tenant, password="change-me-now")
        mgr = _emp(tenant, "M", user_id=mgr_u.id)
        emp = _emp(tenant, "E", user_id=emp_u.id, manager_id=mgr.id)
        lt = _leave_type()
        bal = LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("10"))
        out = _request(emp, lt.code)
        _req, task = _pending_task(out.id)
        workflow.act(task.id, mgr_u.id, "approve")
        lr = LeaveRequest.objects.get(id=out.id)
        assert lr.status == LeaveStatus.APPROVED.value and lr.decided_by == mgr_u.id
        bal.refresh_from_db()
        assert bal.balance == Decimal("9")  # 1 working day debited
        assert OutboxEvent.objects.filter(name="hr.leave.approved", payload__request_id=str(out.id)).exists()


def test_reject_sets_rejected_no_debit(synced, provision):
    tenant = provision(slug="lw3", modules=("hr",))
    with tenant_context(tenant):
        mgr_u = users.create_user("m@lw3.test", tenant, password="change-me-now")
        emp_u = users.create_user("e@lw3.test", tenant, password="change-me-now")
        mgr = _emp(tenant, "M", user_id=mgr_u.id)
        emp = _emp(tenant, "E", user_id=emp_u.id, manager_id=mgr.id)
        lt = _leave_type()
        bal = LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("10"))
        out = _request(emp, lt.code)
        _req, task = _pending_task(out.id)
        workflow.act(task.id, mgr_u.id, "reject", comment="no")
        lr = LeaveRequest.objects.get(id=out.id)
        assert lr.status == LeaveStatus.REJECTED.value
        bal.refresh_from_db()
        assert bal.balance == Decimal("10")  # untouched


def test_non_approval_leave_auto_applies(synced, provision):
    tenant = provision(slug="lw4", modules=("hr",))
    with tenant_context(tenant):
        emp_u = users.create_user("e@lw4.test", tenant, password="change-me-now")
        emp = _emp(tenant, "E", user_id=emp_u.id)
        lt = _leave_type(code="comp", requires_approval=False, paid=False)
        out = _request(emp, lt.code)
        lr = LeaveRequest.objects.get(id=out.id)
        assert lr.status == LeaveStatus.APPROVED.value
        assert not ApprovalRequest.objects.filter(entity_id=out.id).exists()  # no workflow


def test_insufficient_balance_rolls_back_approval(synced, provision):
    tenant = provision(slug="lw5", modules=("hr",))
    with tenant_context(tenant):
        mgr_u = users.create_user("m@lw5.test", tenant, password="change-me-now")
        emp_u = users.create_user("e@lw5.test", tenant, password="change-me-now")
        mgr = _emp(tenant, "M", user_id=mgr_u.id)
        emp = _emp(tenant, "E", user_id=emp_u.id, manager_id=mgr.id)
        lt = _leave_type()
        bal = LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("0"))
        out = _request(emp, lt.code)
        _req, task = _pending_task(out.id)
        with pytest.raises(HrError):
            workflow.act(task.id, mgr_u.id, "approve")  # insufficient balance → validator raises
        lr = LeaveRequest.objects.get(id=out.id)
        assert lr.status == LeaveStatus.PENDING.value  # rolled back
        bal.refresh_from_db()
        assert bal.balance == Decimal("0")  # not debited


def test_unlinked_employee_routes_to_hr_manager_not_filer_chain(synced, provision):
    tenant = provision(slug="lw6", modules=("hr",))
    with tenant_context(tenant):
        # The filing admin is an employee WITH a manager — proving routing does NOT walk the filer's chain.
        admin_u = users.create_user("a@lw6.test", tenant, password="change-me-now")
        admin_mgr_u = users.create_user("am@lw6.test", tenant, password="change-me-now")
        hrm_u = users.create_user("hr@lw6.test", tenant, password="change-me-now")
        iam.set_user_roles(hrm_u.id, ["hr_manager"])
        admin_mgr = _emp(tenant, "AM", user_id=admin_mgr_u.id)
        _emp(tenant, "A", user_id=admin_u.id, manager_id=admin_mgr.id)
        emp = _emp(tenant, "U")  # unlinked subject — no user
        lt = _leave_type(code="annual6")
        LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("10"))
        out = commands.create_leave(
            LeaveRequestIn(leave_type_code=lt.code, start_date=date(2026, 11, 3),
                           end_date=date(2026, 11, 3), employee_id=emp.id),
            actor_id=admin_u.id,
        )
        req, task = _pending_task(out.id)
        assert req.submitted_by is None  # unlinked → no submitter identity
        assert task.assignee_id == hrm_u.id  # hr_manager fallback, NOT the filer's manager


def test_backfill_opens_requests_for_in_flight_pending_leave(synced, provision):
    tenant = provision(slug="lw7", modules=("hr",))
    with tenant_context(tenant):
        from easybiz.modules.hr import seed

        mgr_u = users.create_user("m@lw7.test", tenant, password="change-me-now")
        emp_u = users.create_user("e@lw7.test", tenant, password="change-me-now")
        mgr = _emp(tenant, "M", user_id=mgr_u.id)
        emp = _emp(tenant, "E", user_id=emp_u.id, manager_id=mgr.id)
        lt = _leave_type(code="annual7")
        LeaveBalance.objects.create(employee=emp, leave_type=lt, year=2026, balance=Decimal("10"))
        # Simulate a pre-migration pending request with no workflow request.
        lr = LeaveRequest.objects.create(
            employee=emp, leave_type=lt, start_date=date(2026, 11, 3), end_date=date(2026, 11, 3),
            working_days=Decimal("1"), status=LeaveStatus.PENDING.value,
        )
        assert not ApprovalRequest.objects.filter(entity_id=lr.id).exists()
        seed.backfill_in_flight()
        req, task = _pending_task(lr.id)
        assert task.assignee_id == mgr_u.id and req.context["leave_type_code"] == lt.code
        # Idempotent: a second run opens no duplicate.
        seed.backfill_in_flight()
        assert ApprovalRequest.objects.filter(entity_id=lr.id).count() == 1

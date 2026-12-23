from datetime import date, datetime, timezone

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest, WorkflowDefinition
from easybiz.modules.attendance import commands
from easybiz.modules.attendance.enums import DaySource, RegularizationStatus
from easybiz.modules.attendance.models import AttendanceDay
from easybiz.modules.hr.models import Employee

DAY = date(2026, 11, 2)
REQ_IN = datetime(2026, 11, 2, 9, 0, tzinfo=timezone.utc)
REQ_OUT = datetime(2026, 11, 2, 17, 0, tzinfo=timezone.utc)


def _employee_user(tenant, slug):
    user = users.create_user(f"emp@{slug}.test", tenant, password="change-me-now")
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                  hire_date=date(2020, 1, 1), user_id=user.id)
    return emp, user


def _approver(tenant, slug):
    u = users.create_user(f"app@{slug}.test", tenant, password="change-me-now")
    iam.set_user_roles(u.id, ["attendance_admin"])
    return u


def _file(emp, actor_id):
    return commands.request_regularization(employee_id=emp.id, work_date=DAY, requested_in=REQ_IN,
                                           requested_out=REQ_OUT, reason="missed out punch", actor_id=actor_id)


def _act(request_id, approver_id, decision):
    task = ApprovalRequest.objects.get(entity_id=request_id, status="pending").tasks.get(status="pending", assignee_id=approver_id)
    workflow.act(task.id, approver_id, decision)


def test_workflow_definition_seeded(synced, provision):
    tenant = provision(slug="rg0", modules=("hr", "attendance"))
    with tenant_context(tenant):
        assert WorkflowDefinition.objects.filter(request_type="attendance.regularization").exists()


def test_approve_regularizes_day(synced, provision):
    tenant = provision(slug="rg1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp, _user = _employee_user(tenant, "rg1")
        approver = _approver(tenant, "rg1")
        reg = _file(emp, approver.id)
        _act(reg.id, approver.id, "approve")
        reg.refresh_from_db()
        assert reg.status == RegularizationStatus.APPROVED
        day = AttendanceDay.objects.get(employee_id=emp.id, work_date=DAY)
        assert day.finalized is True and day.source == DaySource.REGULARIZED and day.worked_minutes == 480


def test_reject_leaves_day_untouched(synced, provision):
    tenant = provision(slug="rg2", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp, _user = _employee_user(tenant, "rg2")
        approver = _approver(tenant, "rg2")
        reg = _file(emp, approver.id)
        _act(reg.id, approver.id, "reject")
        reg.refresh_from_db()
        assert reg.status == RegularizationStatus.REJECTED
        assert not AttendanceDay.objects.filter(employee_id=emp.id, work_date=DAY).exists()

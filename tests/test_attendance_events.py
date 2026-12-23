import uuid

from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.modules.attendance.handlers import deactivate_badges_on_termination
from easybiz.modules.attendance.models import EmployeeBadge


def test_termination_deactivates_badges(synced, provision):
    tenant = provision(slug="ev1", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        EmployeeBadge.objects.create(employee_id=emp, badge="B-1", device_id=None)
        deactivate_badges_on_termination({"payload": {"employee_id": str(emp)}})
        assert EmployeeBadge.objects.filter(employee_id=emp, active=False).count() == 1


def test_day_finalized_published_on_regularization(synced, provision):
    # regularization approval finalizes a day and must publish attendance.day.finalized
    from datetime import date, datetime, timezone

    from easybiz.core.iam import service as iam
    from easybiz.core.users import service as users
    from easybiz.core.workflow import service as workflow
    from easybiz.core.workflow.models import ApprovalRequest
    from easybiz.modules.attendance import commands
    from easybiz.modules.hr.models import Employee

    tenant = provision(slug="ev2", modules=("hr", "attendance"))
    with tenant_context(tenant):
        user = users.create_user("emp@ev2.test", tenant, password="change-me-now")
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), user_id=user.id)
        approver = users.create_user("app@ev2.test", tenant, password="change-me-now")
        iam.set_user_roles(approver.id, ["attendance_admin"])
        reg = commands.request_regularization(
            employee_id=emp.id, work_date=date(2026, 11, 2),
            requested_in=datetime(2026, 11, 2, 9, 0, tzinfo=timezone.utc),
            requested_out=datetime(2026, 11, 2, 17, 0, tzinfo=timezone.utc), reason="x", actor_id=approver.id)
        task = ApprovalRequest.objects.get(entity_id=reg.id, status="pending").tasks.get(status="pending", assignee_id=approver.id)
        workflow.act(task.id, approver.id, "approve")
        assert OutboxEvent.objects.filter(name="attendance.day.finalized").exists()

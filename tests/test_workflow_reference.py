from datetime import date
from uuid import uuid4

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role, UserRole
from easybiz.core.users import service as users
from easybiz.core.workflow import commands, service
from easybiz.modules.hr.models import Employee
from tests.test_hr_positions_api import _setup


class RefHandler:
    def on_approved(self, request):
        events.publish("ref.approved", {"rid": str(request.id)}, producer="core")

    def on_rejected(self, request):
        pass


def _tok(tenant, user):
    return encode_tenant_token(user.id, tenant.schema_name)


def _act(task_id, token, slug, decision):
    return Client().post(
        f"/api/core/workflow/tasks/{task_id}/act",
        data={"decision": decision},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def test_my_tasks_and_act_endpoints(synced, provision):
    tenant, _ = _setup(provision, "wr1")
    with tenant_context(tenant):
        appr = users.create_user("a@wr1.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=appr.id, role=iam.create_role(tenant, "ap", [], ""))
        sub = users.create_user("s@wr1.test", tenant, password="change-me-now")
        commands.set_definition(None, request_type="payroll.run", name="W", is_active=True,
                                auto_approve_when_no_step=False,
                                steps=[{"order": 1, "name": "Ap", "approver_type": "role", "approver_ref": "ap"}])
        req = service.submit("payroll.run", entity_type="e", entity_id=uuid4(), submitted_by=sub.id, context={})
        token = _tok(tenant, appr)
    listed = Client().get(
        "/api/core/workflow/my-tasks", HTTP_HOST="wr1.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    ).json()
    assert len(listed) == 1
    r = _act(listed[0]["id"], token, "wr1", "approve")
    assert r.status_code == 200 and r.json()["status"] == "approved"


def test_my_tasks_filter_and_context(synced, provision):
    tenant, _ = _setup(provision, "wr3")
    with tenant_context(tenant):
        appr = users.create_user("a@wr3.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=appr.id, role=iam.create_role(tenant, "ap", [], ""))
        sub = users.create_user("s@wr3.test", tenant, password="change-me-now")
        for rt in ("timesheets.entry", "hr.leave"):
            commands.set_definition(None, request_type=rt, name=rt, is_active=True,
                                    auto_approve_when_no_step=False,
                                    steps=[{"order": 1, "name": "Ap", "approver_type": "role", "approver_ref": "ap"}])
            service.submit(rt, entity_type=rt, entity_id=uuid4(), submitted_by=sub.id, context={"hours": 8})
        token = _tok(tenant, appr)
    rows = Client().get(
        "/api/core/workflow/my-tasks?request_type=hr.leave",
        HTTP_HOST="wr3.localhost", HTTP_AUTHORIZATION=f"Bearer {token}",
    ).json()
    assert len(rows) == 1 and rows[0]["request_type"] == "hr.leave"
    assert rows[0]["context"] == {"hours": 8} and rows[0]["entity_id"]


def test_reference_amount_routing_with_manager_and_sod(synced, provision):
    tenant, _ = _setup(provision, "wr2")
    with tenant_context(tenant):
        service.register_handler("payroll.run", RefHandler())
        cfo = users.create_user("cfo@wr2.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=cfo.id, role=iam.create_role(tenant, "cfo", [], ""))
        mgr_user = users.create_user("m@wr2.test", tenant, password="change-me-now")
        sub_user = users.create_user("e@wr2.test", tenant, password="change-me-now")
        mgr = Employee.objects.create(employee_no="M", first_name="M", last_name="G", hire_date=date(2026, 1, 1), user_id=mgr_user.id)
        Employee.objects.create(employee_no="E", first_name="E", last_name="P", hire_date=date(2026, 1, 1), user_id=sub_user.id, manager_id=mgr.id)
        commands.set_definition(
            None, request_type="payroll.run", name="Pay", is_active=True, auto_approve_when_no_step=False,
            steps=[
                {"order": 1, "name": "Manager", "approver_type": "employee_manager"},
                {"order": 2, "name": "CFO", "approver_type": "role", "approver_ref": "cfo",
                 "condition": {"op": "gt", "left": {"var": "context.amount"}, "right": 1000000}},
            ],
        )
        req = service.submit("payroll.run", entity_type="e", entity_id=uuid4(),
                             submitted_by=sub_user.id, context={"amount": 5000000})
        # step 1 → manager
        t1 = req.tasks.get(step_order=1)
        assert t1.assignee_id == mgr_user.id
        service.act(t1.id, mgr_user.id, "approve")
        req.refresh_from_db()
        # step 2 → CFO (amount over threshold)
        assert req.status == "pending" and req.current_order == 2
        t2 = req.tasks.get(step_order=2)
        assert t2.assignee_id == cfo.id
        service.act(t2.id, cfo.id, "approve")
        req.refresh_from_db()
        assert req.status == "approved"
        assert OutboxEvent.objects.filter(name="ref.approved", payload__rid=str(req.id)).exists()

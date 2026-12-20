from datetime import date
from uuid import uuid4

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role, UserRole
from easybiz.core.users import service as users
from easybiz.core.workflow import commands, service
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee
from tests.test_hr_positions_api import _setup


def _role_with_holder(tenant, role_name, email):
    u = users.create_user(email, tenant, password="change-me-now")
    role = iam.create_role(tenant, role_name, [], "")
    UserRole.objects.create(user_id=u.id, role=role)
    return u


def _def(request_type="payroll.run", steps=None, auto=False):
    commands.set_definition(
        None,
        request_type=request_type,
        name="W",
        is_active=True,
        auto_approve_when_no_step=auto,
        steps=steps or [],
    )


def _submit(submitted_by, request_type="payroll.run", context=None):
    return service.submit(
        request_type,
        entity_type="payroll.run",
        entity_id=uuid4(),
        submitted_by=submitted_by,
        context=context or {},
    )


def _role_step(ref, order=1, **over):
    return {"order": order, "name": f"step{order}", "approver_type": "role", "approver_ref": ref, **over}


def test_submit_creates_tasks_for_first_step(synced, provision):
    tenant, _ = _setup(provision, "ws1")
    with tenant_context(tenant):
        approver = _role_with_holder(tenant, "approvers", "a@ws1.test")
        submitter = users.create_user("s@ws1.test", tenant, password="change-me-now")
        _def(steps=[_role_step("approvers")])
        req = _submit(submitter.id)
        assert req.status == "pending" and req.number
        tasks = list(req.tasks.all())
        assert [t.assignee_id for t in tasks] == [approver.id]


def test_amount_threshold_routing(synced, provision):
    tenant, _ = _setup(provision, "ws2")
    with tenant_context(tenant):
        hi = _role_with_holder(tenant, "cfo", "cfo@ws2.test")
        submitter = users.create_user("s@ws2.test", tenant, password="change-me-now")
        step = _role_step("cfo", condition={"op": "gt", "left": {"var": "context.amount"}, "right": 1000})
        _def(steps=[step])
        over = _submit(submitter.id, context={"amount": 5000})
        assert over.current_order == 1 and over.tasks.count() == 1
        under = _submit(submitter.id, context={"amount": 10})
        assert under.status == "approved" or under.tasks.count() == 0  # step not applicable


def test_sod_excludes_submitter(synced, provision):
    tenant, _ = _setup(provision, "ws3")
    with tenant_context(tenant):
        submitter = _role_with_holder(tenant, "approvers", "s@ws3.test")  # submitter holds the role
        other = _role_with_holder(tenant, "approvers2", "o@ws3.test")
        UserRole.objects.create(user_id=other.id, role=Role.objects.get(name="approvers"))  # both hold "approvers"
        _def(steps=[_role_step("approvers")])
        req = _submit(submitter.id)
        assignees = [t.assignee_id for t in req.tasks.all()]
        assert submitter.id not in assignees and other.id in assignees


def test_fail_closed_blocks_when_no_approver(synced, provision):
    tenant, _ = _setup(provision, "ws4")
    with tenant_context(tenant):
        submitter = users.create_user("s@ws4.test", tenant, password="change-me-now")
        _def(steps=[_role_step("nobody")])  # role with no holders
        req = _submit(submitter.id)
        assert req.status == "pending" and req.tasks.count() == 0  # blocked, not approved


def test_on_empty_skip_advances(synced, provision):
    tenant, _ = _setup(provision, "ws5")
    with tenant_context(tenant):
        approver = _role_with_holder(tenant, "second", "a@ws5.test")
        submitter = users.create_user("s@ws5.test", tenant, password="change-me-now")
        _def(steps=[
            _role_step("ghosts", order=1, on_empty="skip"),
            _role_step("second", order=2),
        ])
        req = _submit(submitter.id)
        assert req.current_order == 2 and [t.assignee_id for t in req.tasks.all()] == [approver.id]


def test_employee_manager_resolution(synced, provision):
    tenant, _ = _setup(provision, "ws6")
    with tenant_context(tenant):
        mgr_user = users.create_user("m@ws6.test", tenant, password="change-me-now")
        sub_user = users.create_user("e@ws6.test", tenant, password="change-me-now")
        mgr = Employee.objects.create(employee_no="M", first_name="M", last_name="Gr", hire_date=date(2026, 1, 1), user_id=mgr_user.id)
        Employee.objects.create(employee_no="E", first_name="E", last_name="Mp", hire_date=date(2026, 1, 1), user_id=sub_user.id, manager_id=mgr.id)
        _def(steps=[{"order": 1, "name": "mgr", "approver_type": "employee_manager"}])
        req = _submit(sub_user.id)
        assert [t.assignee_id for t in req.tasks.all()] == [mgr_user.id]


def test_auto_approve_when_no_applicable_step(synced, provision):
    tenant, _ = _setup(provision, "ws7")
    with tenant_context(tenant):
        _role_with_holder(tenant, "cfo", "cfo@ws7.test")
        submitter = users.create_user("s@ws7.test", tenant, password="change-me-now")
        step = _role_step("cfo", condition={"op": "gt", "left": {"var": "context.amount"}, "right": 1000000})
        _def(steps=[step], auto=True)
        req = _submit(submitter.id, context={"amount": 1})  # condition never applies
        assert req.status == "approved"


def test_missing_required_context_fails_closed(synced, provision):
    tenant, _ = _setup(provision, "ws9")
    with tenant_context(tenant):
        _role_with_holder(tenant, "cfo", "cfo@ws9.test")
        submitter = users.create_user("s@ws9.test", tenant, password="change-me-now")
        step = _role_step(
            "cfo",
            condition={"op": "gt", "left": {"var": "context.amount"}, "right": 1000},
            require_context=["amount"],
        )
        _def(steps=[step], auto=True)  # even with auto-approve, a missing required var must block
        req = _submit(submitter.id, context={})  # no amount → must NOT silently approve
        assert req.status == "pending" and req.tasks.count() == 0


def test_no_active_definition_fails_closed(synced, provision):
    tenant, _ = _setup(provision, "ws10")
    with tenant_context(tenant):
        submitter = users.create_user("s@ws10.test", tenant, password="change-me-now")
        # No definition registered for this request type — must NOT silently auto-approve.
        req = _submit(submitter.id, request_type="unconfigured.type")
        assert req.status == "pending" and req.tasks.count() == 0


def test_my_tasks_returns_pending_for_assignee(synced, provision):
    tenant, _ = _setup(provision, "ws8")
    with tenant_context(tenant):
        approver = _role_with_holder(tenant, "approvers", "a@ws8.test")
        submitter = users.create_user("s@ws8.test", tenant, password="change-me-now")
        _def(steps=[_role_step("approvers")])
        _submit(submitter.id)
        assert len(service.my_tasks(approver.id)) == 1
        assert service.my_tasks(submitter.id) == []

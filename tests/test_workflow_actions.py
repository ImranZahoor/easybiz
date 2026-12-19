from uuid import uuid4

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role, UserRole
from easybiz.core.users import service as users
from easybiz.core.workflow import commands, service
from easybiz.core.workflow.commands import WorkflowError
from tests.test_hr_positions_api import _setup


class RecordingHandler:
    def on_approved(self, request):
        events.publish("test.wf_approved", {"rid": str(request.id)}, producer="core")

    def on_rejected(self, request):
        events.publish("test.wf_rejected", {"rid": str(request.id)}, producer="core")


class FailingHandler:
    def on_approved(self, request):
        raise RuntimeError("boom")

    def on_rejected(self, request):
        pass


def _holder(tenant, role, email):
    u = users.create_user(email, tenant, password="change-me-now")
    r = Role.objects.filter(name=role).first() or iam.create_role(tenant, role, [], "")
    UserRole.objects.create(user_id=u.id, role=r)
    return u


def _def(steps, rt="payroll.run"):
    commands.set_definition(None, request_type=rt, name="W", is_active=True,
                            auto_approve_when_no_step=False, steps=steps)


def _submit(sub, rt="payroll.run"):
    return service.submit(rt, entity_type="e", entity_id=uuid4(), submitted_by=sub, context={})


def _rs(ref, order=1, **o):
    return {"order": order, "name": f"s{order}", "approver_type": "role", "approver_ref": ref, **o}


def test_approve_single_step_calls_handler(synced, provision):
    tenant, _ = _setup(provision, "wa1")
    with tenant_context(tenant):
        service.register_handler("payroll.run", RecordingHandler())
        appr = _holder(tenant, "ap", "a@wa1.test")
        sub = users.create_user("s@wa1.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        task = req.tasks.first()
        out = service.act(task.id, appr.id, "approve")
        assert out.status == "approved"
        assert OutboxEvent.objects.filter(name="test.wf_approved", payload__rid=str(req.id)).exists()


def test_handler_exception_rolls_back_approval(synced, provision):
    tenant, _ = _setup(provision, "wa2")
    with tenant_context(tenant):
        service.register_handler("payroll.run", FailingHandler())
        appr = _holder(tenant, "ap", "a@wa2.test")
        sub = users.create_user("s@wa2.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        task = req.tasks.first()
        with pytest.raises(RuntimeError):
            service.act(task.id, appr.id, "approve")
        req.refresh_from_db()
        assert req.status == "pending"  # rolled back, not approved


def test_reject_calls_on_rejected(synced, provision):
    tenant, _ = _setup(provision, "wa3")
    with tenant_context(tenant):
        service.register_handler("payroll.run", RecordingHandler())
        appr = _holder(tenant, "ap", "a@wa3.test")
        sub = users.create_user("s@wa3.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        out = service.act(req.tasks.first().id, appr.id, "reject")
        assert out.status == "rejected"
        assert OutboxEvent.objects.filter(name="test.wf_rejected").exists()


def test_all_of_needs_every_approver(synced, provision):
    tenant, _ = _setup(provision, "wa4")
    with tenant_context(tenant):
        a1 = _holder(tenant, "ap", "a1@wa4.test")
        a2 = _holder(tenant, "ap", "a2@wa4.test")
        sub = users.create_user("s@wa4.test", tenant, password="change-me-now")
        _def([_rs("ap", rule="all_of")])
        req = _submit(sub.id)
        tasks = list(req.tasks.all())
        service.act(tasks[0].id, tasks[0].assignee_id, "approve")
        req.refresh_from_db()
        assert req.status == "pending"  # one of two approved
        service.act(tasks[1].id, tasks[1].assignee_id, "approve")
        req.refresh_from_db()
        assert req.status == "approved"


def test_any_of_min_approvals_satisfies_and_skips_sibling(synced, provision):
    tenant, _ = _setup(provision, "wa5")
    with tenant_context(tenant):
        a1 = _holder(tenant, "ap", "a1@wa5.test")
        a2 = _holder(tenant, "ap", "a2@wa5.test")
        sub = users.create_user("s@wa5.test", tenant, password="change-me-now")
        _def([_rs("ap", rule="any_of", min_approvals=1)])
        req = _submit(sub.id)
        tasks = list(req.tasks.all())
        service.act(tasks[0].id, tasks[0].assignee_id, "approve")
        req.refresh_from_db()
        assert req.status == "approved"
        assert req.tasks.filter(status="skipped").count() == 1


def test_multi_step_advance(synced, provision):
    tenant, _ = _setup(provision, "wa6")
    with tenant_context(tenant):
        a1 = _holder(tenant, "s1role", "a1@wa6.test")
        a2 = _holder(tenant, "s2role", "a2@wa6.test")
        sub = users.create_user("s@wa6.test", tenant, password="change-me-now")
        _def([_rs("s1role", order=1), _rs("s2role", order=2)])
        req = _submit(sub.id)
        service.act(req.tasks.get(step_order=1).id, a1.id, "approve")
        req.refresh_from_db()
        assert req.status == "pending" and req.current_order == 2
        assert [t.assignee_id for t in req.tasks.filter(step_order=2)] == [a2.id]


def test_return_sets_returned(synced, provision):
    tenant, _ = _setup(provision, "wa7")
    with tenant_context(tenant):
        appr = _holder(tenant, "ap", "a@wa7.test")
        sub = users.create_user("s@wa7.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        out = service.act(req.tasks.first().id, appr.id, "return")
        assert out.status == "returned"


def test_delegate_reassigns_and_rejects_submitter(synced, provision):
    tenant, _ = _setup(provision, "wa8")
    with tenant_context(tenant):
        appr = _holder(tenant, "ap", "a@wa8.test")
        other = users.create_user("o@wa8.test", tenant, password="change-me-now")
        sub = users.create_user("s@wa8.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        task = req.tasks.first()
        with pytest.raises(WorkflowError):
            service.act(task.id, appr.id, "delegate", delegate_to=appr.id)  # delegate to self rejected
        service.act(task.id, appr.id, "delegate", delegate_to=other.id)
        task.refresh_from_db()
        assert task.assignee_id == other.id and task.delegated_to == other.id
        with pytest.raises(WorkflowError):
            service.act(task.id, other.id, "delegate", delegate_to=sub.id)  # delegate to submitter rejected


def test_double_act_rejected(synced, provision):
    tenant, _ = _setup(provision, "wa9")
    with tenant_context(tenant):
        service.register_handler("payroll.run", RecordingHandler())
        appr = _holder(tenant, "ap", "a@wa9.test")
        sub = users.create_user("s@wa9.test", tenant, password="change-me-now")
        _def([_rs("ap")])
        req = _submit(sub.id)
        task = req.tasks.first()
        service.act(task.id, appr.id, "approve")
        with pytest.raises(WorkflowError):
            service.act(task.id, appr.id, "approve")  # request already decided

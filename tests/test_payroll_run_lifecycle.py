from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee, EmployeeBankAccount
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.enums import PaymentMethod, PayRunStatus, PayslipStatus
from easybiz.modules.payroll.handlers import sync_run_from_request
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    SalaryStructure,
    StructureComponent,
)
from easybiz.modules.payroll.types import CreateRunParams

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _structure(with_ot=False):
    PayComponent.objects.get_or_create(
        code="basic",
        defaults=dict(name="Basic", kind="earning", method="fixed", config={"amount": "50000"}, effective_from=FROM),
    )
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    if with_ot:
        PayComponent.objects.get_or_create(
            code="ot",
            defaults=dict(name="OT", kind="earning", method="formula", config={"formula": "basic / 26"}, effective_from=FROM),
        )
        StructureComponent.objects.create(structure=s, component_code="ot", order=1)
    return s


def _group(code="m"):
    from easybiz.modules.payroll.models import PayGroup

    return PayGroup.objects.create(code=code, name="Monthly", proration="fixed_26", hours_per_day=Decimal("8"))


def _member(group, structure, no, hire=date(2020, 1, 1), method=PaymentMethod.BANK_TRANSFER, banked=True, overrides=None):
    emp = Employee.objects.create(employee_no=no, first_name=no, last_name="X", hire_date=hire)
    EmployeeSalary.objects.create(
        employee_id=emp.id, effective_from=FROM, structure=structure, pay_group=group,
        amount=Decimal("50000"), payment_method=method.value, overrides=overrides or {},
    )
    if banked:
        EmployeeBankAccount.objects.create(
            employee=emp, bank_name="B", account_title="T", account_number="123",
            is_primary=True, is_approved=True,
        )
    return emp


def _approver(tenant, email):
    u = users.create_user(email, tenant, password="change-me-now")
    iam.set_user_roles(u.id, ["payroll_approver"])
    return u


def _run(group, actor):
    return commands.create_run(CreateRunParams(actor_id=actor, pay_group_id=group.id, period_start=PS, period_end=PE))


def _pending(run):
    req = ApprovalRequest.objects.get(entity_id=run.id, status="pending")
    return req, req.tasks.get(status="pending")


def test_full_lifecycle_draft_to_paid(synced, provision):
    tenant = provision(slug="rl1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        emp = _member(group, s, "E")
        submitter = users.create_user("sub@rl1.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@rl1.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        run.refresh_from_db()
        assert run.employee_count == 1
        commands.submit_run(run, submitter.id)
        run.refresh_from_db()
        assert run.status == PayRunStatus.PENDING_APPROVAL
        _req, task = _pending(run)
        assert task.assignee_id == approver.id
        workflow.act(task.id, approver.id, "approve")
        run.refresh_from_db()
        assert run.status == PayRunStatus.APPROVED
        commands.mark_paid(run, submitter.id)
        run.refresh_from_db()
        assert run.status == PayRunStatus.PAID and run.paid_at is not None
        slip = run.payslips.get(employee_id=emp.id)
        assert slip.status == PayslipStatus.PAID and slip.number
        events = OutboxEvent.objects.filter(name="payroll.run.completed", payload__run_id=str(run.id))
        assert events.count() == 1
        p = events.first().payload
        assert p["version"] == 2 and p["departments"] and p["net_pay"] == "50000.0000"


def test_sod_submitter_cannot_approve(synced, provision):
    tenant = provision(slug="rl2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "E")
        submitter = _approver(tenant, "sub@rl2.test")  # submitter also holds the approver role
        other = _approver(tenant, "app2@rl2.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)
        _req, task = _pending(run)
        assert task.assignee_id == other.id  # SoD: never the submitter


def test_reject_returns_to_draft_then_resubmit_opens_fresh_request(synced, provision):
    tenant = provision(slug="rl3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "E")
        submitter = users.create_user("sub@rl3.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@rl3.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)
        req1, task1 = _pending(run)
        workflow.act(task1.id, approver.id, "reject", comment="fix it")
        run.refresh_from_db()
        assert run.status == PayRunStatus.DRAFT
        commands.submit_run(run, submitter.id)
        run.refresh_from_db()
        assert run.status == PayRunStatus.PENDING_APPROVAL and run.approval_request_id != req1.id
        with pytest.raises(DomainError):
            workflow.act(task1.id, approver.id, "approve")  # stale task on a rejected request


def test_return_reconciles_to_draft_via_sync(synced, provision):
    tenant = provision(slug="rl4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "E")
        submitter = users.create_user("sub@rl4.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@rl4.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)
        _req, task = _pending(run)
        workflow.act(task.id, approver.id, "return", comment="redo")
        run.refresh_from_db()  # no handler callback fired for RETURN
        sync_run_from_request(run)
        run.refresh_from_db()
        assert run.status == PayRunStatus.DRAFT


def test_cash_joiner_passes_submit(synced, provision):
    tenant = provision(slug="rl5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "J", hire=date(2026, 11, 14), method=PaymentMethod.CASH, banked=False)
        submitter = users.create_user("sub@rl5.test", tenant, password="change-me-now")
        _approver(tenant, "app@rl5.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)  # cash payee, no account needed
        run.refresh_from_db()
        assert run.status == PayRunStatus.PENDING_APPROVAL


def test_bank_transfer_without_account_blocks_submit(synced, provision):
    tenant = provision(slug="rl6", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "E", method=PaymentMethod.BANK_TRANSFER, banked=False)
        submitter = users.create_user("sub@rl6.test", tenant, password="change-me-now")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        with pytest.raises(PayrollError):
            commands.submit_run(run, submitter.id)


def test_compute_run_skips_failing_member_and_blocks_submit(synced, provision):
    tenant = provision(slug="rl7", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure(with_ot=True)
        _member(group, s, "G")
        bad = _member(group, s, "B", overrides={"ot": {"formula": "ot + 1"}})  # self-cycle -> FormulaError
        submitter = users.create_user("sub@rl7.test", tenant, password="change-me-now")
        run = _run(group, submitter.id)
        _run_out, failed = commands.compute_run(run, submitter.id)
        run.refresh_from_db()
        assert bad.id in failed and run.employee_count == 1
        with pytest.raises(PayrollError):
            commands.submit_run(run, submitter.id)


def test_mark_paid_is_idempotent(synced, provision):
    tenant = provision(slug="rl8", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        emp = _member(group, s, "E")
        submitter = users.create_user("sub@rl8.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@rl8.test")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)
        _req, task = _pending(run)
        workflow.act(task.id, approver.id, "approve")
        run.refresh_from_db()
        commands.mark_paid(run, submitter.id)
        first_number = run.payslips.get(employee_id=emp.id).number
        commands.mark_paid(run, submitter.id)  # no-op on an already-paid run
        assert run.payslips.get(employee_id=emp.id).number == first_number
        assert OutboxEvent.objects.filter(name="payroll.run.completed", payload__run_id=str(run.id)).count() == 1


def test_bad_component_config_flags_member_not_500(synced, provision):
    tenant = provision(slug="rl10", modules=("hr", "payroll"))
    with tenant_context(tenant):
        # A fixed component created with no amount in config: compute must raise a DomainError
        # (flagged member), not a raw KeyError that escapes the per-employee savepoint.
        PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                    config={}, effective_from=FROM)
        s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
        StructureComponent.objects.create(structure=s, component_code="basic", order=0)
        group = _group()
        emp = Employee.objects.create(employee_no="E", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=group,
                                      amount=Decimal("50000"), payment_method=PaymentMethod.CASH.value)
        submitter = users.create_user("sub@rl10.test", tenant, password="change-me-now")
        run = _run(group, submitter.id)
        _out, failed = commands.compute_run(run, submitter.id)
        run.refresh_from_db()
        assert emp.id in failed and run.employee_count == 0
        with pytest.raises(PayrollError):
            commands.submit_run(run, submitter.id)


def test_recompute_refused_once_not_draft(synced, provision):
    tenant = provision(slug="rl9", modules=("hr", "payroll"))
    with tenant_context(tenant):
        group, s = _group(), _structure()
        _member(group, s, "E")
        submitter = users.create_user("sub@rl9.test", tenant, password="change-me-now")
        run = _run(group, submitter.id)
        commands.compute_run(run, submitter.id)
        commands.submit_run(run, submitter.id)
        run.refresh_from_db()
        with pytest.raises(PayrollError):
            commands.compute_run(run, submitter.id)  # not draft

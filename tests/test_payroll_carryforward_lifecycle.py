import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.enums import CarryForwardStatus, PaymentMethod
from easybiz.modules.payroll.models import (
    DeductionCarryForward,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)
from easybiz.modules.payroll.types import CreateRunParams

FROM = date(2020, 1, 1)
NOV = (date(2026, 11, 1), date(2026, 11, 30))
DEC = (date(2026, 12, 1), date(2026, 12, 31))


def _setup(min_net="0", deferrable_ded=None):
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "60000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    if deferrable_ded is not None:
        PayComponent.objects.create(code="ded", name="Ded", kind="deduction", method="fixed",
                                    config={"amount": deferrable_ded}, deferrable=True,
                                    deferral_priority=100, effective_from=FROM)
        StructureComponent.objects.create(structure=s, component_code="ded", order=1)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"),
                                min_net=Decimal(min_net))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g,
                                  amount=Decimal("60000"), payment_method=PaymentMethod.CASH.value)
    return g, emp


def _open_row(emp, balance):
    return DeductionCarryForward.objects.create(
        employee_id=emp.id, component_code="ins", source_payslip_id=uuid.uuid4(),
        original_amount=Decimal(balance), balance=Decimal(balance), status=CarryForwardStatus.OPEN.value)


def _actors(tenant, i):
    submitter = users.create_user(f"sub@{i}.test", tenant, password="change-me-now")
    approver = users.create_user(f"app@{i}.test", tenant, password="change-me-now")
    iam.set_user_roles(approver.id, ["payroll_approver"])
    return submitter, approver


def _pay(g, submitter, approver, period):
    run = commands.create_run(CreateRunParams(actor_id=submitter.id, pay_group_id=g.id,
                                              period_start=period[0], period_end=period[1]))
    commands.compute_run(run, submitter.id)
    commands.submit_run(run, submitter.id)
    task = ApprovalRequest.objects.get(entity_id=run.id, status="pending").tasks.get(status="pending")
    workflow.act(task.id, approver.id, "approve")
    run.refresh_from_db()
    return commands.mark_paid(run, submitter.id)


def test_defer_at_pay_creates_ledger_row(synced, provision):
    tenant = provision(slug="cfl1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", deferrable_ded="30000")  # floor defers 20000 of the 30000
        submitter, approver = _actors(tenant, "cfl1")
        _pay(g, submitter, approver, NOV)
        rows = DeductionCarryForward.objects.filter(employee_id=emp.id, status=CarryForwardStatus.OPEN.value)
        assert rows.count() == 1 and rows.first().balance == Decimal("20000.0000")


def test_recover_at_pay_reduces_fifo_and_closes(synced, provision):
    tenant = provision(slug="cfl2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        row = _open_row(emp, "5000")
        submitter, approver = _actors(tenant, "cfl2")
        _pay(g, submitter, approver, NOV)
        row.refresh_from_db()
        assert row.balance == Decimal("0.0000") and row.status == CarryForwardStatus.CLOSED


def test_partial_recovery_leaves_balance(synced, provision):
    tenant = provision(slug="cfl3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="58000")  # only 2000 of room
        row = _open_row(emp, "5000")
        submitter, approver = _actors(tenant, "cfl3")
        _pay(g, submitter, approver, NOV)
        row.refresh_from_db()
        assert row.balance == Decimal("3000.0000") and row.status == CarryForwardStatus.OPEN


def test_overlapping_runs_do_not_double_recover(synced, provision):
    tenant = provision(slug="cfl4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        _open_row(emp, "5000")
        submitter, approver = _actors(tenant, "cfl4")
        # Two periods both compute a 5000 recovery while the row is still open.
        nov = commands.create_run(CreateRunParams(actor_id=submitter.id, pay_group_id=g.id, period_start=NOV[0], period_end=NOV[1]))
        commands.compute_run(nov, submitter.id)
        dec = commands.create_run(CreateRunParams(actor_id=submitter.id, pay_group_id=g.id, period_start=DEC[0], period_end=DEC[1]))
        commands.compute_run(dec, submitter.id)
        # Pay Nov -> closes the row. Pay Dec -> nothing left to recover.
        commands.submit_run(nov, submitter.id)
        t1 = ApprovalRequest.objects.get(entity_id=nov.id, status="pending").tasks.get(status="pending")
        workflow.act(t1.id, approver.id, "approve")
        nov.refresh_from_db(); commands.mark_paid(nov, submitter.id)
        commands.submit_run(dec, submitter.id)
        t2 = ApprovalRequest.objects.get(entity_id=dec.id, status="pending").tasks.get(status="pending")
        workflow.act(t2.id, approver.id, "approve")
        dec.refresh_from_db(); commands.mark_paid(dec, submitter.id)
        dec_slip = dec.payslips.get(employee_id=emp.id)
        cf = next((l for l in dec_slip.lines.all() if l.component_code == "carryforward"), None)
        assert (cf is None or cf.amount == Decimal("0.00")) and dec_slip.net == Decimal("60000.00")


def test_min_net_zero_no_ledger_touch(synced, provision):
    tenant = provision(slug="cfl5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        submitter, approver = _actors(tenant, "cfl5")
        _pay(g, submitter, approver, NOV)
        assert DeductionCarryForward.objects.filter(employee_id=emp.id).count() == 0

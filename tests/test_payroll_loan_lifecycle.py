from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.enums import LoanStatus, PaymentMethod
from easybiz.modules.payroll.models import (
    EmployeeLoan,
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


def _setup(slug_i, max_pct="1.00"):
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "60000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"),
                                max_deduction_pct=Decimal(max_pct))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g,
                                  amount=Decimal("60000"), payment_method=PaymentMethod.CASH.value)
    return g, emp


def _loan(emp, installment, balance):
    return EmployeeLoan.objects.create(employee_id=emp.id, principal=Decimal(balance), installment=Decimal(installment),
                                       balance=Decimal(balance), number=f"LN-{balance}", status=LoanStatus.ACTIVE.value)


def _approver(tenant, email):
    u = users.create_user(email, tenant, password="change-me-now")
    iam.set_user_roles(u.id, ["payroll_approver"])
    return u


def _sap(run, submitter_id, approver):
    commands.submit_run(run, submitter_id)
    task = ApprovalRequest.objects.get(entity_id=run.id, status="pending").tasks.get(status="pending")
    workflow.act(task.id, approver.id, "approve")
    run.refresh_from_db()
    return commands.mark_paid(run, submitter_id)


def _run(g, submitter_id, period):
    run = commands.create_run(CreateRunParams(actor_id=submitter_id, pay_group_id=g.id, period_start=period[0], period_end=period[1]))
    commands.compute_run(run, submitter_id)
    return run


def _loan_line(run, emp):
    slip = run.payslips.get(employee_id=emp.id)
    return next(l for l in slip.lines.all() if l.component_code == "loan")


def test_full_lifecycle_decrements_balance_at_pay(synced, provision):
    tenant = provision(slug="ll1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup("ll1")
        loan = _loan(emp, "10000", "50000")
        submitter = users.create_user("sub@ll1.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@ll1.test")
        _sap(_run(g, submitter.id, NOV), submitter.id, approver)
        loan.refresh_from_db()
        assert loan.balance == Decimal("40000.0000") and loan.status == LoanStatus.ACTIVE


def test_carry_forward_when_capped(synced, provision):
    tenant = provision(slug="ll2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup("ll2", max_pct="0.50")  # cap 30,000 of 60,000
        loan = _loan(emp, "40000", "40000")
        submitter = users.create_user("sub@ll2.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@ll2.test")
        _sap(_run(g, submitter.id, NOV), submitter.id, approver)
        loan.refresh_from_db()
        assert loan.balance == Decimal("10000.0000")  # 40,000 − 30,000 collected carries forward


def test_loan_closed_between_compute_and_pay_is_refunded(synced, provision):
    tenant = provision(slug="ll4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup("ll4")
        loan = _loan(emp, "10000", "50000")
        submitter = users.create_user("sub@ll4.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@ll4.test")
        run = _run(g, submitter.id, NOV)  # schedules a 10,000 loan line
        commands.close_loan(loan.id, submitter.id)  # admin forgives it before payment
        _sap(run, submitter.id, approver)
        loan.refresh_from_db()
        assert loan.balance == Decimal("50000.0000") and loan.status == LoanStatus.CLOSED  # untouched
        slip = run.payslips.get(employee_id=emp.id)
        assert _loan_line(run, emp).amount == Decimal("0.00") and slip.net == slip.gross  # refunded


def test_overlapping_runs_reconcile_no_over_collect(synced, provision):
    tenant = provision(slug="ll3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup("ll3")
        loan = _loan(emp, "10000", "15000")  # 1.5 installments remain
        submitter = users.create_user("sub@ll3.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@ll3.test")
        nov = _run(g, submitter.id, NOV)
        dec = _run(g, submitter.id, DEC)  # both computed against the undecremented 15,000 → each schedules 10,000
        assert _loan_line(nov, emp).amount == Decimal("10000.00") and _loan_line(dec, emp).amount == Decimal("10000.00")
        _sap(nov, submitter.id, approver)
        loan.refresh_from_db()
        assert loan.balance == Decimal("5000.0000")
        _sap(dec, submitter.id, approver)  # reconciles against the now-5,000 balance
        loan.refresh_from_db()
        assert loan.balance == Decimal("0.0000") and loan.status == LoanStatus.CLOSED
        assert _loan_line(dec, emp).amount == Decimal("5000.00")  # not the scheduled 10,000

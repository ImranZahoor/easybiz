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
from easybiz.modules.payroll.enums import PaymentMethod, PayslipStatus
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    Payslip,
    PayslipLine,
    SalaryStructure,
    StructureComponent,
)
from easybiz.modules.payroll.types import CreateRunParams

FROM = date(2020, 1, 1)
OCT = (date(2026, 10, 1), date(2026, 10, 31))
NOV = (date(2026, 11, 1), date(2026, 11, 30))
DEC = (date(2026, 12, 1), date(2026, 12, 31))


def _setup():
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "50000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g,
                                  amount=Decimal("50000"), payment_method=PaymentMethod.CASH.value)
    return g, emp, s


def _paid_october(emp, g):
    slip = Payslip.objects.create(employee_id=emp.id, pay_group=g, period_start=OCT[0], period_end=OCT[1],
                                  status=PayslipStatus.PAID.value, gross=Decimal("50000"), net=Decimal("50000"))
    PayslipLine.objects.create(payslip=slip, sequence=0, component_code="basic", component_version_id=uuid.uuid4(),
                               kind="earning", method="fixed", amount=Decimal("50000"))
    return slip


def _raise(emp, g, s, amount="60000"):
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=OCT[0], structure=s, pay_group=g,
                                  amount=Decimal(amount), overrides={"basic": {"amount": amount}},
                                  payment_method=PaymentMethod.CASH.value)


def _approver(tenant, email):
    u = users.create_user(email, tenant, password="change-me-now")
    iam.set_user_roles(u.id, ["payroll_approver"])
    return u


def _run(g, submitter_id, period):
    run = commands.create_run(CreateRunParams(actor_id=submitter_id, pay_group_id=g.id, period_start=period[0], period_end=period[1]))
    commands.compute_run(run, submitter_id)
    return run


def _decision_task(run):
    return ApprovalRequest.objects.get(entity_id=run.id, status="pending").tasks.get(status="pending")


def _arrears(run, emp):
    slip = run.payslips.get(employee_id=emp.id)
    return next((l for l in slip.lines.all() if l.component_code == "arrears"), None)


def test_arrears_settled_at_pay_not_repaid(synced, provision):
    tenant = provision(slug="al1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        oct_slip = _paid_october(emp, g)
        _raise(emp, g, s, "60000")
        submitter = users.create_user("sub@al1.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@al1.test")
        nov = _run(g, submitter.id, NOV)
        assert _arrears(nov, emp).amount == Decimal("10000.00")
        commands.submit_run(nov, submitter.id)
        workflow.act(_decision_task(nov).id, approver.id, "approve")
        nov.refresh_from_db()
        commands.mark_paid(nov, submitter.id)
        oct_slip.refresh_from_db()
        assert oct_slip.settled_entitlement == Decimal("60000.0000")  # settled at pay
        dec = _run(g, submitter.id, DEC)
        assert _arrears(dec, emp) is None  # October no longer owes


def test_rejected_run_does_not_settle(synced, provision):
    tenant = provision(slug="al2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        oct_slip = _paid_october(emp, g)
        _raise(emp, g, s, "60000")
        submitter = users.create_user("sub@al2.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@al2.test")
        nov = _run(g, submitter.id, NOV)
        commands.submit_run(nov, submitter.id)
        workflow.act(_decision_task(nov).id, approver.id, "reject", comment="redo")
        oct_slip.refresh_from_db()
        assert oct_slip.settled_entitlement is None  # never settled (only at mark-paid)


def test_further_raise_before_pay_does_not_overpay_approved_arrears(synced, provision):
    tenant = provision(slug="al4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        oct_slip = _paid_october(emp, g)
        _raise(emp, g, s, "60000")  # +10,000 for October
        submitter = users.create_user("sub@al4.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@al4.test")
        nov = _run(g, submitter.id, NOV)
        assert _arrears(nov, emp).amount == Decimal("10000.00")  # approved at 10,000
        commands.submit_run(nov, submitter.id)
        workflow.act(_decision_task(nov).id, approver.id, "approve")
        nov.refresh_from_db()
        # A FURTHER raise to 70,000 lands on October between approval and payment.
        EmployeeSalary.objects.filter(employee_id=emp.id, effective_from=OCT[0]).update(
            amount=Decimal("70000"), overrides={"basic": {"amount": "70000"}})
        commands.mark_paid(nov, submitter.id)
        assert _arrears(nov, emp).amount == Decimal("10000.00")  # paid only the approved 10,000, not 20,000
        oct_slip.refresh_from_db()
        assert oct_slip.settled_entitlement == Decimal("60000.0000")  # settled by what was paid
        dec = _run(g, submitter.id, DEC)
        # Dec picks up the October remainder (10,000) + November's own new arrears (the 70k raise is
        # effective Oct, so it raised Nov retroactively too) = 20,000.
        assert _arrears(dec, emp).amount == Decimal("20000.00")


def test_overlapping_runs_do_not_double_pay_arrears(synced, provision):
    tenant = provision(slug="al3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        oct_slip = _paid_october(emp, g)
        _raise(emp, g, s, "60000")
        submitter = users.create_user("sub@al3.test", tenant, password="change-me-now")
        approver = _approver(tenant, "app@al3.test")
        nov = _run(g, submitter.id, NOV)
        dec = _run(g, submitter.id, DEC)  # both computed before either pays → each schedules 10,000
        assert _arrears(nov, emp).amount == Decimal("10000.00") and _arrears(dec, emp).amount == Decimal("10000.00")
        commands.submit_run(nov, submitter.id)
        workflow.act(_decision_task(nov).id, approver.id, "approve")
        nov.refresh_from_db()
        commands.mark_paid(nov, submitter.id)
        commands.submit_run(dec, submitter.id)
        workflow.act(_decision_task(dec).id, approver.id, "approve")
        dec.refresh_from_db()
        commands.mark_paid(dec, submitter.id)
        oct_slip.refresh_from_db()
        assert oct_slip.settled_entitlement == Decimal("60000.0000")  # not driven past the true entitlement
        assert _arrears(dec, emp).amount == Decimal("0.00")  # reconciled away — not paid twice

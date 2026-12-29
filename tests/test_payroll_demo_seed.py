from decimal import Decimal

from django.core.management import call_command
from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, UserRole
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation, DeductionCarryForward, PayComponent, PayGroup, PayRun

# 5 demo components (make_components, incl. the deferrable garnishment) + the seeded
# `lop`, `loan`, `arrears`, `carryforward`, `clawback` marker components.
EXPECTED_COMPONENTS = 16  # 5 demo + 6 lifecycle markers (lop/loan/arrears/carryforward/clawback/piecework) + 5 statutory


def test_seed_creates_demo_and_is_idempotent(synced, provision):
    tenant = provision(slug="demo", modules=("hr", "payroll"))
    call_command("seed_payroll_demo", "demo")
    with tenant_context(tenant):
        assert PayGroup.objects.filter(code="monthly").exists()
        assert PayComponent.objects.count() == EXPECTED_COMPONENTS
        statuses = set(PayRun.objects.values_list("status", flat=True))
        assert PayRunStatus.PAID in statuses and PayRunStatus.DRAFT in statuses
        approver_role = Role.objects.get(name="payroll_approver")
        assert UserRole.objects.filter(role=approver_role).count() == 2

    call_command("seed_payroll_demo", "demo")  # idempotent
    with tenant_context(tenant):
        assert PayRun.objects.count() == 2
        assert PayComponent.objects.count() == EXPECTED_COMPONENTS


def test_demo_draft_run_shows_lop_line(synced, provision):
    from easybiz.modules.hr.models import Employee as HrEmployee

    tenant = provision(slug="demo2", modules=("hr", "payroll"))
    call_command("seed_payroll_demo", "demo2")
    with tenant_context(tenant):
        draft = PayRun.objects.get(status=PayRunStatus.DRAFT.value)
        e3 = HrEmployee.objects.get(employee_no="E3")
        slip = draft.payslips.get(employee_id=e3.id)
        lop = slip.lines.get(component_code="lop")
        assert lop.amount > Decimal("0") and slip.net < slip.gross
        # E4 has an active loan → its draft-run payslip shows a recovery line.
        e4 = HrEmployee.objects.get(employee_no="E4")
        loan_line = draft.payslips.get(employee_id=e4.id).lines.get(component_code="loan")
        assert loan_line.amount == Decimal("5000.00")
        # E2 had a raise back-dated into the paid October → its Nov draft payslip shows arrears.
        e2 = HrEmployee.objects.get(employee_no="E2")
        arrears_line = draft.payslips.get(employee_id=e2.id).lines.get(component_code="arrears")
        assert arrears_line.amount > Decimal("0")


def test_demo_seed_creates_a_pending_clawback(synced, provision):
    tenant = provision(slug="demo4", modules=("hr", "payroll"))
    call_command("seed_payroll_demo", "demo4")
    with tenant_context(tenant):
        # a back-dated salary cut into paid October surfaces as a pending overpayment clawback
        assert ClawbackObligation.objects.filter(status=ClawbackStatus.PENDING_APPROVAL.value).exists()


def test_demo_seed_creates_a_carry_forward_row(synced, provision):
    tenant = provision(slug="demo3", modules=("hr", "payroll"))
    call_command("seed_payroll_demo", "demo3")
    with tenant_context(tenant):
        # the paid October run deferred part of a low-paid joiner's garnishment under the net floor
        assert DeductionCarryForward.objects.filter(balance__gt=Decimal("0")).exists()

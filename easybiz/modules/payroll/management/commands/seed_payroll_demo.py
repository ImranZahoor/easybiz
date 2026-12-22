from datetime import date
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django_tenants.utils import get_tenant_model, tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.kernel import state
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.enums import RequestStatus, TaskStatus
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.enums import LeaveStatus
from easybiz.modules.hr.models import Calendar, Employee, EmployeeBankAccount, LeaveRequest, LeaveType
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.enums import PaymentMethod
from easybiz.modules.payroll.models import PayGroup
from easybiz.modules.payroll.types import (
    CreateComponentParams,
    CreateLoanParams,
    CreatePayGroupParams,
    CreateRunParams,
    CreateSalaryParams,
    CreateStructureParams,
    StructureComponentIn,
)

FROM = date(2020, 1, 1)
OCT = (date(2026, 10, 1), date(2026, 10, 31))
NOV = (date(2026, 11, 1), date(2026, 11, 30))
PASSWORD = "change-me-now"

COMPONENTS = [
    dict(code="basic", name="Basic salary", kind="earning", method="fixed", config={"amount": "50000"}, prorated=True),
    dict(code="house_rent", name="House rent", kind="earning", method="percent", config={"percent": "50", "of": ["basic"]}, prorated=True),
    dict(code="transport", name="Transport", kind="earning", method="fixed", config={"amount": "5000"}, prorated=True),
    dict(code="overtime", name="Overtime", kind="earning", method="formula", config={"formula": "basic / divisor_days / hours_per_day * ot_hours * 2"}),
    dict(code="garnishment", name="Court garnishment", kind="deduction", method="fixed", config={"amount": "3000"},
         deferrable=True, deferral_priority=100),
]
# (employee_no, basic, payment_method, hire_date, has_bank_account)
EMPLOYEES = [
    ("E1", "90000", PaymentMethod.BANK_TRANSFER, FROM, True),
    ("E2", "70000", PaymentMethod.BANK_TRANSFER, FROM, True),
    ("E3", "55000", PaymentMethod.BANK_TRANSFER, FROM, True),
    ("E4", "50000", PaymentMethod.BANK_TRANSFER, FROM, True),
    ("E5", "48000", PaymentMethod.CHEQUE, FROM, False),
    ("E6", "40000", PaymentMethod.CASH, date(2026, 10, 20), False),  # cash joiner, no bank account
]


def make_components(admin_id):
    for spec in COMPONENTS:
        commands.create_component(CreateComponentParams(actor_id=admin_id, effective_from=FROM, **spec))


def make_structures(admin_id):
    # overtime is defined (visible in the admin) but left out of structures — it needs an ot_hours
    # input per run, which this static demo does not provide.
    staff = commands.create_structure(CreateStructureParams(
        actor_id=admin_id, code="staff", name="Staff", effective_from=FROM,
        components=[StructureComponentIn(component_code=c, order=i)
                    for i, c in enumerate(["basic", "house_rent", "transport", "garnishment", "lop"])],
    ))
    management = commands.create_structure(CreateStructureParams(
        actor_id=admin_id, code="management", name="Management", effective_from=FROM,
        components=[StructureComponentIn(component_code=c, order=i)
                    for i, c in enumerate(["basic", "house_rent", "transport", "lop"])],
    ))
    return staff, management


def make_unpaid_leave():
    """An approved unpaid-leave request for E3 in the Nov draft-run period, so its payslip shows a
    loss-of-pay line. Seeds a default working calendar if none exists."""
    if not Calendar.objects.filter(is_default=True).exists():
        Calendar.objects.create(code="payroll_std", name="Standard", is_default=True, weekend_days=[5, 6])
    leave_type, _ = LeaveType.objects.get_or_create(
        code="unpaid_lwp", defaults={"name": "Leave without pay", "paid": False, "requires_approval": False},
    )
    LeaveRequest.objects.create(
        employee=Employee.objects.get(employee_no="E3"), leave_type=leave_type,
        start_date=date(2026, 11, 10), end_date=date(2026, 11, 11), working_days=Decimal("2"),
        status=LeaveStatus.APPROVED.value,
    )


def make_employees(group, staff, management, admin_id):
    for no, basic, method, hire, banked in EMPLOYEES:
        structure = management if no in ("E1", "E2") else staff
        emp = Employee.objects.create(employee_no=no, first_name=no, last_name="Demo", hire_date=hire)
        commands.create_salary(CreateSalaryParams(
            actor_id=admin_id, employee_id=emp.id, effective_from=max(FROM, hire), amount=Decimal(basic),
            structure_id=structure.id, pay_group_id=group.id, payment_method=method.value,
            overrides={"basic": {"amount": basic}},
        ))
        if banked:
            EmployeeBankAccount.objects.create(employee=emp, bank_name="Demo Bank", account_title=f"{no} Demo",
                                               account_number=f"ACC-{no}", is_primary=True, is_approved=True)


def make_arrears_raise(group, management, admin_id):
    """A raise for E2 back-dated into the already-paid October period, so the Nov draft run shows
    an arrears line for the under-paid October."""
    commands.create_salary(CreateSalaryParams(
        actor_id=admin_id, employee_id=Employee.objects.get(employee_no="E2").id, effective_from=OCT[0],
        amount=Decimal("80000"), structure_id=management.id, pay_group_id=group.id,
        payment_method=PaymentMethod.BANK_TRANSFER.value, overrides={"basic": {"amount": "80000"}},
    ))


def make_overpayment_cut(group, staff, admin_id):
    """A salary cut for E5 back-dated into the already-paid October period, so the Nov draft run
    auto-detects a pending overpayment clawback."""
    commands.create_salary(CreateSalaryParams(
        actor_id=admin_id, employee_id=Employee.objects.get(employee_no="E5").id, effective_from=OCT[0],
        amount=Decimal("38000"), structure_id=staff.id, pay_group_id=group.id,
        payment_method=PaymentMethod.CHEQUE.value, overrides={"basic": {"amount": "38000"}},
    ))


def make_loan(admin_id):
    """An active loan for E4 so the Nov draft run shows a recovery line."""
    commands.create_loan(CreateLoanParams(
        actor_id=admin_id, employee_id=Employee.objects.get(employee_no="E4").id,
        principal=Decimal("30000"), installment=Decimal("5000"), note="Advance",
    ))


def make_paid_run(group, admin_id, approver_id):
    run = commands.create_run(CreateRunParams(actor_id=admin_id, pay_group_id=group.id, period_start=OCT[0], period_end=OCT[1]))
    commands.compute_run(run, admin_id)
    commands.submit_run(run, admin_id)
    request = ApprovalRequest.objects.get(entity_id=run.id, status=RequestStatus.PENDING.value)
    # Two approvers are seeded, so the step opens a task each — act on this approver's own.
    task = request.tasks.get(status=TaskStatus.PENDING.value, assignee_id=approver_id)
    workflow.act(task.id, approver_id, "approve")
    run.refresh_from_db()
    commands.mark_paid(run, admin_id)


def make_draft_run(group, admin_id):
    run = commands.create_run(CreateRunParams(actor_id=admin_id, pay_group_id=group.id, period_start=NOV[0], period_end=NOV[1]))
    commands.compute_run(run, admin_id)


def make_user(tenant, email, roles):
    user = users.create_user(email, tenant, password=PASSWORD)
    iam.set_user_roles(user.id, roles)
    return user


def seed_demo(tenant, stdout=None) -> bool:
    """Idempotent demo payroll: components, structures, a monthly group, employees, a paid + a draft
    run, and users across roles. Returns False (and does nothing) if already seeded."""
    with tenant_context(tenant):
        if PayGroup.objects.filter(code="monthly").exists():
            return False
        admin = make_user(tenant, f"padmin@{tenant.slug}.test", ["payroll_admin"])
        approver = make_user(tenant, f"papprover1@{tenant.slug}.test", ["payroll_approver"])
        make_user(tenant, f"papprover2@{tenant.slug}.test", ["payroll_approver"])
        make_components(admin.id)
        staff, management = make_structures(admin.id)
        group = commands.create_pay_group(CreatePayGroupParams(
            actor_id=admin.id, code="monthly", name="Monthly", proration="fixed_26", min_net=Decimal("60000")))
        make_employees(group, staff, management, admin.id)
        make_unpaid_leave()  # before the Nov draft run so compute picks up the LOP
        make_loan(admin.id)  # before the Nov draft run so compute picks up the recovery
        make_paid_run(group, admin.id, approver.id)
        make_arrears_raise(group, management, admin.id)  # after Oct is paid → Nov shows arrears
        make_overpayment_cut(group, staff, admin.id)  # after Oct is paid → Nov detects a clawback
        make_draft_run(group, admin.id)
        make_user(tenant, f"employee1@{tenant.slug}.test", ["hr_employee"])
        make_user(tenant, f"employee2@{tenant.slug}.test", ["hr_employee"])
    if stdout:
        for who in ("padmin", "papprover1", "papprover2", "employee1", "employee2"):
            stdout.write(f"  {who}@{tenant.slug}.test / {PASSWORD}")
    return True


class Command(BaseCommand):
    """Seed a realistic demo payroll (components, structures, employees, a paid + draft run, users)."""

    def add_arguments(self, parser) -> None:
        parser.add_argument("slug")

    def handle(self, *args, **options) -> None:
        tenant = get_tenant_model().objects.filter(slug=options["slug"]).first()
        if tenant is None:
            raise CommandError(f"no tenant with slug {options['slug']!r}")
        if not state.is_enabled(tenant, "payroll"):
            raise CommandError(f"payroll is not enabled for {options['slug']!r}")
        self.stdout.write(f"seeding payroll demo for {tenant.slug!r} …")
        if seed_demo(tenant, self.stdout):
            self.stdout.write("done — demo logins above")
        else:
            self.stdout.write("already seeded — nothing to do")

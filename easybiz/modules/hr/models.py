import uuid

from django.db import models
from django.db.models import Q

from easybiz.modules.hr.enums import (
    AccrualPeriod,
    CaseKind,
    CaseStatus,
    ChecklistItemStatus,
    ChecklistRunStatus,
    ChecklistTrigger,
    ContractKind,
    CustomFieldKind,
    EmployeeStatus,
    EmploymentEventKind,
    LeaveStatus,
    WorkerType,
)


class Grade(models.Model):
    """A seniority/pay grade or band (e.g. L6, BPS-17). `code` is an immutable key other modules
    reference by value (payroll formulas, attendance overtime eligibility)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=150)
    level = models.PositiveIntegerField(default=0)  # higher = more senior; for ordering
    description = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Cadre(models.Model):
    """A career family / job stream (e.g. Technical IC, Management). A position belongs to one.
    Nothing outside HR references a cadre, so `code` is editable (unlike Grade)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Position(models.Model):
    """A job position/title an employee can be assigned to; code, if set, is unique."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=30, unique=True, null=True, blank=True)
    title = models.CharField(max_length=200)
    grade = models.ForeignKey(Grade, null=True, blank=True, on_delete=models.PROTECT, related_name="positions")
    cadre = models.ForeignKey(Cadre, null=True, blank=True, on_delete=models.PROTECT, related_name="positions")
    description = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Employee(models.Model):
    """A person employed by the tenant; `user_id` links to their login account while live."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_no = models.CharField(max_length=50, unique=True)
    user_id = models.UUIDField(null=True, blank=True)

    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    middle_name = models.CharField(max_length=100, blank=True, default="")
    preferred_name = models.CharField(max_length=100, blank=True, default="")

    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=30, blank=True, default="")
    nationality = models.CharField(max_length=60, blank=True, default="")

    email = models.CharField(max_length=254, blank=True, default="")
    personal_email = models.CharField(max_length=254, blank=True, default="")
    phone = models.CharField(max_length=40, blank=True, default="")
    phone_alt = models.CharField(max_length=40, blank=True, default="")
    address_line1 = models.CharField(max_length=200, blank=True, default="")
    address_line2 = models.CharField(max_length=200, blank=True, default="")
    city = models.CharField(max_length=100, blank=True, default="")
    region = models.CharField(max_length=100, blank=True, default="")
    postal_code = models.CharField(max_length=20, blank=True, default="")
    country_code = models.CharField(max_length=2, blank=True, default="")

    emergency_name = models.CharField(max_length=150, blank=True, default="")
    emergency_phone = models.CharField(max_length=40, blank=True, default="")
    emergency_relationship = models.CharField(max_length=60, blank=True, default="")

    org_unit_id = models.UUIDField(null=True, blank=True)
    position = models.ForeignKey(Position, null=True, blank=True, on_delete=models.PROTECT)
    manager_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(
        max_length=10, choices=EmployeeStatus.choices(), default=EmployeeStatus.ACTIVE.value
    )
    hire_date = models.DateField()
    termination_date = models.DateField(null=True, blank=True)  # set in Slice 2
    probation_end = models.DateField(null=True, blank=True)  # used in Slice 4

    bank_ref = models.CharField(max_length=140, blank=True, default="")  # opaque reference only (deprecated)

    national_id = models.CharField(max_length=40, blank=True, default="")
    worker_type = models.CharField(
        max_length=20, choices=WorkerType.choices(), default=WorkerType.PERMANENT.value
    )
    work_province = models.CharField(max_length=80, blank=True, default="")
    contractor_id = models.UUIDField(null=True, blank=True)

    photo_ref = models.CharField(max_length=300, blank=True, default="")
    custom = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee_no"], name="hr_employee_no"),
            models.UniqueConstraint(
                fields=["user_id"],
                condition=Q(user_id__isnull=False) & ~Q(status=EmployeeStatus.TERMINATED.value),
                name="hr_user_once",
            ),
        ]
        indexes = [
            models.Index(fields=["user_id"]),
            models.Index(fields=["org_unit_id"]),
            models.Index(fields=["status"]),
            models.Index(fields=["manager_id"]),
        ]

    @property
    def display_label(self) -> str:
        """Human label for references, e.g. a timesheet reviewer's name."""
        return f"{self.first_name} {self.last_name}".strip()


class EmployeeBankAccount(models.Model):
    """A bank account for payroll; payroll pays only an approved account."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="bank_accounts")
    bank_name = models.CharField(max_length=120)
    account_title = models.CharField(max_length=140)
    account_number = models.CharField(max_length=60, blank=True, default="")
    iban = models.CharField(max_length=40, blank=True, default="")
    is_primary = models.BooleanField(default=False)
    is_approved = models.BooleanField(default=False)
    approved_by = models.UUIDField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hr_bank_account"
        constraints = [
            models.UniqueConstraint(
                fields=["employee"],
                condition=Q(is_primary=True),
                name="hr_bank_one_primary",
            )
        ]


class Education(models.Model):
    """A degree or qualification earned by an employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="education")
    institution = models.CharField(max_length=200)
    degree = models.CharField(max_length=150, blank=True, default="")
    field_of_study = models.CharField(max_length=150, blank=True, default="")
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    grade = models.CharField(max_length=60, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class CustomField(models.Model):
    """A tenant-registered custom field; employee `custom` values are validated against this."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    key = models.CharField(max_length=50, unique=True)
    label = models.CharField(max_length=150)
    kind = models.CharField(max_length=10, choices=CustomFieldKind.choices())
    options = models.JSONField(default=list)
    required = models.BooleanField(default=False)
    employee_editable = models.BooleanField(default=False)  # Slice 5 ESS uses it
    is_active = models.BooleanField(default=True)
    order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class Contract(models.Model):
    """An employment contract held by an employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="contracts")
    kind = models.CharField(max_length=10, choices=ContractKind.choices())
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    weekly_hours = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class EmploymentEvent(models.Model):
    """A history row recording a hire, transfer, promotion, or status change."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="history")
    kind = models.CharField(max_length=20, choices=EmploymentEventKind.choices())
    effective_date = models.DateField()
    from_value = models.CharField(max_length=200, blank=True, default="")
    to_value = models.CharField(max_length=200, blank=True, default="")
    note = models.CharField(max_length=300, blank=True, default="")
    actor_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Experience(models.Model):
    """A prior employment entry in an employee's work history."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="experience")
    employer = models.CharField(max_length=200)
    title = models.CharField(max_length=150, blank=True, default="")
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    location = models.CharField(max_length=150, blank=True, default="")
    description = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class Calendar(models.Model):
    """A work calendar defining weekend days, used to compute leave duration."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    is_default = models.BooleanField(default=False)
    weekend_days = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)


class Holiday(models.Model):
    """A non-working date on a calendar."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    calendar = models.ForeignKey(Calendar, on_delete=models.CASCADE, related_name="holidays")
    date = models.DateField()
    name = models.CharField(max_length=150)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["calendar", "date"], name="hr_holiday_once"),
        ]


class LeaveType(models.Model):
    """A configured kind of leave (e.g. annual, sick) governing accrual and approval rules."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    paid = models.BooleanField(default=True)
    requires_approval = models.BooleanField(default=True)
    accrual_rate = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    accrual_period = models.CharField(
        max_length=10, choices=AccrualPeriod.choices(), default=AccrualPeriod.NONE.value
    )
    probation_allowance = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    carryover_cap = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    max_balance = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    allow_negative = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class LeaveBalance(models.Model):
    """An employee's leave balance for a leave type in a given year."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(
        Employee, on_delete=models.CASCADE, related_name="leave_balances"
    )
    leave_type = models.ForeignKey(LeaveType, on_delete=models.PROTECT)
    year = models.IntegerField()
    balance = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["employee", "leave_type", "year"], name="hr_leavebalance_once"
            ),
        ]


class LeaveRequest(models.Model):
    """A requested leave period for an employee, moving pending -> approved/rejected/cancelled."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(
        Employee, on_delete=models.CASCADE, related_name="leave_requests"
    )
    leave_type = models.ForeignKey(LeaveType, on_delete=models.PROTECT)
    start_date = models.DateField()
    end_date = models.DateField()
    start_half = models.BooleanField(default=False)
    end_half = models.BooleanField(default=False)
    working_days = models.DecimalField(max_digits=6, decimal_places=2)
    status = models.CharField(
        max_length=10, choices=LeaveStatus.choices(), default=LeaveStatus.PENDING.value
    )
    reason = models.CharField(max_length=300, blank=True, default="")
    decided_by = models.UUIDField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class ChecklistTemplate(models.Model):
    """A reusable onboarding/offboarding checklist definition."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150)
    trigger = models.CharField(max_length=20, choices=ChecklistTrigger.choices())
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class ChecklistTemplateItem(models.Model):
    """An ordered item within a checklist template."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    template = models.ForeignKey(
        ChecklistTemplate, on_delete=models.CASCADE, related_name="items"
    )
    order = models.IntegerField(default=0)
    label = models.CharField(max_length=200)
    assignee_role = models.CharField(max_length=100, blank=True, default="")


class ChecklistRun(models.Model):
    """A spawned instance of a checklist template, scoped to one employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(
        Employee, on_delete=models.CASCADE, related_name="checklist_runs"
    )
    template = models.ForeignKey(ChecklistTemplate, on_delete=models.PROTECT)
    trigger = models.CharField(max_length=20, choices=ChecklistTrigger.choices())
    status = models.CharField(
        max_length=10,
        choices=ChecklistRunStatus.choices(),
        default=ChecklistRunStatus.OPEN.value,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["employee", "template"], name="hr_checklist_run_once"
            ),
        ]


class ChecklistItem(models.Model):
    """An ordered item within a checklist run, copied from its template at spawn time."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    run = models.ForeignKey(ChecklistRun, on_delete=models.CASCADE, related_name="items")
    order = models.IntegerField(default=0)
    label = models.CharField(max_length=200)
    assignee_role = models.CharField(max_length=100, blank=True, default="")
    status = models.CharField(
        max_length=10,
        choices=ChecklistItemStatus.choices(),
        default=ChecklistItemStatus.PENDING.value,
    )
    completed_by = models.UUIDField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)


class DocumentKind(models.Model):
    """A tenant-managed document category (Permit, Licence, ...). `Document.kind` stores the name
    by value — no FK — so this is a managed list of names, editable by HR admins."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=60, unique=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Document(models.Model):
    """A document (visa, right-to-work, certification, ...) held by an employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="documents")
    kind = models.CharField(max_length=60)
    name = models.CharField(max_length=200)
    issued_date = models.DateField(null=True, blank=True)
    expiry_date = models.DateField(null=True, blank=True)
    file_ref = models.CharField(max_length=300, blank=True, default="")  # empty until F10
    created_at = models.DateTimeField(auto_now_add=True)


class Policy(models.Model):
    """A company policy that employees must acknowledge; `version` bumps on re-issue."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    version = models.CharField(max_length=20, default="1")
    body = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class PolicyAck(models.Model):
    """An employee's acknowledgement of a policy version; one per (policy, employee, version)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    policy = models.ForeignKey(Policy, on_delete=models.PROTECT, related_name="acks")
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE)
    version = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["policy", "employee", "version"], name="hr_policy_ack_once"
            ),
        ]


class Case(models.Model):
    """A grievance/disciplinary/other HR case; `notes` is confidential."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="cases")
    kind = models.CharField(max_length=20, choices=CaseKind.choices())
    subject = models.CharField(max_length=200)
    notes = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=10, choices=CaseStatus.choices(), default=CaseStatus.OPEN.value
    )
    opened_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)


class AccrualRun(models.Model):
    """A history row for one accrual run across a leave type's active employees."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    leave_type = models.ForeignKey(LeaveType, on_delete=models.PROTECT)
    period_key = models.CharField(max_length=20)
    as_of = models.DateField()
    granted = models.IntegerField()
    actor_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AccrualGrant(models.Model):
    """A ledger row recording one period's accrual credit to a balance (idempotency guard)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    balance = models.ForeignKey(LeaveBalance, on_delete=models.CASCADE, related_name="grants")
    period_key = models.CharField(max_length=20)
    amount = models.DecimalField(max_digits=7, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["balance", "period_key"], name="hr_accrualgrant_once"
            ),
        ]

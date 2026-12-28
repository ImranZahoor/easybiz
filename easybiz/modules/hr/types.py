from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from ninja import Schema

from easybiz.core.api.types import Ref
from easybiz.modules.hr.enums import (
    AccrualPeriod,
    CaseKind,
    CaseStatus,
    ChecklistTrigger,
    ContractKind,
    EmployeeStatus,
    EmploymentEventKind,
    LeaveStatus,
    WorkerType,
)

# --- Positions ----------------------------------------------------------------


class PositionIn(Schema):
    """Create-position request body; `code` is optional but must be unique when given."""

    title: str
    code: str | None = None
    grade_id: str | None = None
    cadre_id: str | None = None
    description: str = ""


class GradeIn(Schema):
    code: str
    name: str
    level: int = 0
    description: str = ""


class GradePatch(Schema):
    """Edit a grade; `code` is immutable and intentionally absent."""

    name: str | None = None
    level: int | None = None
    description: str | None = None
    is_active: bool | None = None


class GradeOut(Schema):
    id: str
    code: str
    name: str
    level: int
    description: str
    is_active: bool

    @classmethod
    def of(cls, g) -> GradeOut:
        return cls(id=str(g.id), code=g.code, name=g.name, level=g.level,
                   description=g.description, is_active=g.is_active)


class CadreIn(Schema):
    code: str
    name: str
    description: str = ""


class CadrePatch(Schema):
    """Edit a cadre; `code` is editable (nothing references it by value)."""

    code: str | None = None
    name: str | None = None
    description: str | None = None
    is_active: bool | None = None


class CadreOut(Schema):
    id: str
    code: str
    name: str
    description: str
    is_active: bool

    @classmethod
    def of(cls, c) -> CadreOut:
        return cls(id=str(c.id), code=c.code, name=c.name,
                   description=c.description, is_active=c.is_active)


class DocumentKindIn(Schema):
    name: str


class DocumentKindPatch(Schema):
    name: str | None = None
    is_active: bool | None = None


class DocumentKindOut(Schema):
    id: str
    name: str
    is_active: bool

    @classmethod
    def of(cls, k) -> DocumentKindOut:
        return cls(id=str(k.id), name=k.name, is_active=k.is_active)


class PositionPatch(Schema):
    """Edit-position request body; an omitted field leaves the existing value unchanged."""

    title: str | None = None
    code: str | None = None
    grade_id: str | None = None
    cadre_id: str | None = None
    description: str | None = None
    is_active: bool | None = None


class PositionOut(Schema):
    id: str
    code: str | None
    title: str
    grade_id: str | None
    grade_code: str | None
    grade_name: str | None
    cadre_id: str | None
    cadre_code: str | None
    cadre_name: str | None
    description: str
    is_active: bool
    created_at: str

    @classmethod
    def of(cls, position) -> PositionOut:
        grade = position.grade if position.grade_id else None
        cadre = position.cadre if position.cadre_id else None
        return cls(
            id=str(position.id),
            code=position.code,
            title=position.title,
            grade_id=str(position.grade_id) if position.grade_id else None,
            grade_code=grade.code if grade else None,
            grade_name=grade.name if grade else None,
            cadre_id=str(position.cadre_id) if position.cadre_id else None,
            cadre_code=cadre.code if cadre else None,
            cadre_name=cadre.name if cadre else None,
            description=position.description,
            is_active=position.is_active,
            created_at=position.created_at.isoformat(),
        )


# --- Employees -----------------------------------------------------------------


class EmployeeFields(Schema):
    employee_no: str
    user_id: UUID | None = None
    first_name: str
    last_name: str
    middle_name: str = ""
    preferred_name: str = ""
    date_of_birth: date | None = None
    gender: str = ""
    nationality: str = ""
    email: str = ""
    personal_email: str = ""
    phone: str = ""
    phone_alt: str = ""
    address_line1: str = ""
    address_line2: str = ""
    city: str = ""
    region: str = ""
    postal_code: str = ""
    country_code: str = ""
    emergency_name: str = ""
    emergency_phone: str = ""
    emergency_relationship: str = ""
    org_unit_id: UUID | None = None
    position_id: UUID | None = None
    manager_id: UUID | None = None
    hire_date: date
    probation_end: date | None = None
    bank_ref: str = ""
    national_id: str = ""
    worker_type: WorkerType = WorkerType.PERMANENT
    work_province: str = ""
    contractor_id: UUID | None = None
    photo_ref: str = ""
    custom: dict = {}


class EmployeeIn(EmployeeFields):
    """Create-employee request body."""


class CreateEmployeeParams(EmployeeFields):
    """Command input: request fields plus the server-derived actor."""

    actor_id: UUID


class EmployeePatch(Schema):
    """Edit-employee request body; an omitted field leaves the existing value unchanged."""

    employee_no: str | None = None
    user_id: UUID | None = None
    first_name: str | None = None
    last_name: str | None = None
    middle_name: str | None = None
    preferred_name: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    nationality: str | None = None
    email: str | None = None
    personal_email: str | None = None
    phone: str | None = None
    phone_alt: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    region: str | None = None
    postal_code: str | None = None
    country_code: str | None = None
    emergency_name: str | None = None
    emergency_phone: str | None = None
    emergency_relationship: str | None = None
    org_unit_id: UUID | None = None
    position_id: UUID | None = None
    manager_id: UUID | None = None
    hire_date: date | None = None
    probation_end: date | None = None
    bank_ref: str | None = None
    national_id: str | None = None
    worker_type: WorkerType | None = None
    work_province: str | None = None
    contractor_id: UUID | None = None
    photo_ref: str | None = None
    custom: dict | None = None


class EmployeeOut(Schema):
    id: str
    employee_no: str
    user_id: str | None
    user: Ref | None = None
    first_name: str
    last_name: str
    middle_name: str
    preferred_name: str
    date_of_birth: str | None
    gender: str
    nationality: str
    email: str
    personal_email: str
    phone: str
    phone_alt: str
    address_line1: str
    address_line2: str
    city: str
    region: str
    postal_code: str
    country_code: str
    emergency_name: str
    emergency_phone: str
    emergency_relationship: str
    org_unit_id: str | None
    position_id: str | None
    manager_id: str | None
    manager: Ref | None = None
    status: EmployeeStatus
    hire_date: str
    termination_date: str | None
    probation_end: str | None
    bank_ref: str
    worker_type: str
    work_province: str
    contractor_id: str | None
    photo_ref: str
    custom: dict
    created_at: str
    updated_at: str

    @classmethod
    def of(cls, employee, user_labels: dict[str, str] | None = None) -> EmployeeOut:
        """Serialize an employee; `user_labels` maps `user_id`/`manager_id` to a display label."""
        labels = user_labels or {}
        uid = str(employee.user_id) if employee.user_id else None
        mid = str(employee.manager_id) if employee.manager_id else None
        return cls(
            id=str(employee.id),
            employee_no=employee.employee_no,
            user_id=uid,
            user=Ref(id=uid, label=labels.get(uid) or uid) if uid else None,
            first_name=employee.first_name,
            last_name=employee.last_name,
            middle_name=employee.middle_name,
            preferred_name=employee.preferred_name,
            date_of_birth=employee.date_of_birth.isoformat() if employee.date_of_birth else None,
            gender=employee.gender,
            nationality=employee.nationality,
            email=employee.email,
            personal_email=employee.personal_email,
            phone=employee.phone,
            phone_alt=employee.phone_alt,
            address_line1=employee.address_line1,
            address_line2=employee.address_line2,
            city=employee.city,
            region=employee.region,
            postal_code=employee.postal_code,
            country_code=employee.country_code,
            emergency_name=employee.emergency_name,
            emergency_phone=employee.emergency_phone,
            emergency_relationship=employee.emergency_relationship,
            org_unit_id=str(employee.org_unit_id) if employee.org_unit_id else None,
            position_id=str(employee.position_id) if employee.position_id else None,
            manager_id=mid,
            manager=Ref(id=mid, label=labels.get(mid) or mid) if mid else None,
            status=employee.status,
            hire_date=employee.hire_date.isoformat(),
            termination_date=(
                employee.termination_date.isoformat() if employee.termination_date else None
            ),
            probation_end=employee.probation_end.isoformat() if employee.probation_end else None,
            bank_ref=employee.bank_ref,
            worker_type=employee.worker_type,
            work_province=employee.work_province,
            contractor_id=str(employee.contractor_id) if employee.contractor_id else None,
            photo_ref=employee.photo_ref,
            custom=employee.custom,
            created_at=employee.created_at.isoformat(),
            updated_at=employee.updated_at.isoformat(),
        )


class TeamMemberOut(Schema):
    """Reduced MSS roster view for `/me/reports`; omits bank/identity/sensitive PII."""

    id: str
    employee_no: str
    first_name: str
    last_name: str
    preferred_name: str
    email: str
    phone: str
    org_unit_id: str | None
    position_id: str | None
    manager_id: str | None
    manager: Ref | None = None
    status: EmployeeStatus
    hire_date: str

    @classmethod
    def of(cls, member, labels: dict[str, str] | None = None) -> TeamMemberOut:
        """Serialize a report; `labels` maps `manager_id` to a display label."""
        labels = labels or {}
        mid = str(member.manager_id) if member.manager_id else None
        return cls(
            id=str(member.id),
            employee_no=member.employee_no,
            first_name=member.first_name,
            last_name=member.last_name,
            preferred_name=member.preferred_name,
            email=member.email,
            phone=member.phone,
            org_unit_id=str(member.org_unit_id) if member.org_unit_id else None,
            position_id=str(member.position_id) if member.position_id else None,
            manager_id=mid,
            manager=Ref(id=mid, label=labels.get(mid) or mid) if mid else None,
            status=member.status,
            hire_date=member.hire_date.isoformat(),
        )


class MePatch(Schema):
    """Self-service edit body; structurally limited to safe personal-contact fields."""

    first_name: str | None = None
    last_name: str | None = None
    middle_name: str | None = None
    preferred_name: str | None = None
    phone: str | None = None
    phone_alt: str | None = None
    personal_email: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    region: str | None = None
    postal_code: str | None = None
    country_code: str | None = None
    emergency_name: str | None = None
    emergency_phone: str | None = None
    emergency_relationship: str | None = None
    photo_ref: str | None = None
    custom: dict | None = None


# --- Employment history ---------------------------------------------------------


class TerminateIn(Schema):
    """Terminate-employee request body."""

    effective_date: date
    note: str = ""


class EmploymentEventOut(Schema):
    id: str
    employee_id: str
    kind: EmploymentEventKind
    effective_date: str
    from_value: str
    to_value: str
    note: str
    actor_id: str | None
    created_at: str

    @classmethod
    def of(cls, event) -> EmploymentEventOut:
        return cls(
            id=str(event.id),
            employee_id=str(event.employee_id),
            kind=event.kind,
            effective_date=event.effective_date.isoformat(),
            from_value=event.from_value,
            to_value=event.to_value,
            note=event.note,
            actor_id=str(event.actor_id) if event.actor_id else None,
            created_at=event.created_at.isoformat(),
        )


# --- Custom fields ---------------------------------------------------------------


class CustomFieldIn(Schema):
    """Register-custom-field request body; `key` must be unique."""

    key: str
    label: str
    kind: str
    options: list = []
    required: bool = False
    employee_editable: bool = False


class CustomFieldOut(Schema):
    id: str
    key: str
    label: str
    kind: str
    options: list
    required: bool
    employee_editable: bool
    is_active: bool
    order: int
    created_at: str

    @classmethod
    def of(cls, field) -> CustomFieldOut:
        return cls(
            id=str(field.id),
            key=field.key,
            label=field.label,
            kind=field.kind,
            options=field.options,
            required=field.required,
            employee_editable=field.employee_editable,
            is_active=field.is_active,
            order=field.order,
            created_at=field.created_at.isoformat(),
        )


# --- Education -----------------------------------------------------------------


class EducationFields(Schema):
    institution: str
    degree: str = ""
    field_of_study: str = ""
    start_date: date | None = None
    end_date: date | None = None
    grade: str = ""
    notes: str = ""


class EducationIn(EducationFields):
    """Create-education request body."""


class EducationPatch(Schema):
    """Edit-education request body; an omitted field leaves the existing value unchanged."""

    institution: str | None = None
    degree: str | None = None
    field_of_study: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    grade: str | None = None
    notes: str | None = None


class EducationOut(Schema):
    id: str
    employee_id: str
    institution: str
    degree: str
    field_of_study: str
    start_date: str | None
    end_date: str | None
    grade: str
    notes: str
    created_at: str

    @classmethod
    def of(cls, education) -> EducationOut:
        return cls(
            id=str(education.id),
            employee_id=str(education.employee_id),
            institution=education.institution,
            degree=education.degree,
            field_of_study=education.field_of_study,
            start_date=education.start_date.isoformat() if education.start_date else None,
            end_date=education.end_date.isoformat() if education.end_date else None,
            grade=education.grade,
            notes=education.notes,
            created_at=education.created_at.isoformat(),
        )


# --- Contracts -----------------------------------------------------------------


class ContractFields(Schema):
    kind: ContractKind
    start_date: date
    end_date: date | None = None
    weekly_hours: Decimal | None = None


class ContractIn(ContractFields):
    """Create-contract request body."""


class ContractPatch(Schema):
    """Edit-contract request body; an omitted field leaves the existing value unchanged."""

    kind: ContractKind | None = None
    start_date: date | None = None
    end_date: date | None = None
    weekly_hours: Decimal | None = None


class ContractOut(Schema):
    id: str
    employee_id: str
    kind: ContractKind
    start_date: str
    end_date: str | None
    weekly_hours: str | None
    created_at: str

    @classmethod
    def of(cls, contract) -> ContractOut:
        return cls(
            id=str(contract.id),
            employee_id=str(contract.employee_id),
            kind=contract.kind,
            start_date=contract.start_date.isoformat(),
            end_date=contract.end_date.isoformat() if contract.end_date else None,
            weekly_hours=str(contract.weekly_hours) if contract.weekly_hours is not None else None,
            created_at=contract.created_at.isoformat(),
        )


# --- Experience ----------------------------------------------------------------


class ExperienceFields(Schema):
    employer: str
    title: str = ""
    start_date: date | None = None
    end_date: date | None = None
    location: str = ""
    description: str = ""


class ExperienceIn(ExperienceFields):
    """Create-experience request body."""


class ExperiencePatch(Schema):
    """Edit-experience request body; an omitted field leaves the existing value unchanged."""

    employer: str | None = None
    title: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    location: str | None = None
    description: str | None = None


class ExperienceOut(Schema):
    id: str
    employee_id: str
    employer: str
    title: str
    start_date: str | None
    end_date: str | None
    location: str
    description: str
    created_at: str

    @classmethod
    def of(cls, experience) -> ExperienceOut:
        return cls(
            id=str(experience.id),
            employee_id=str(experience.employee_id),
            employer=experience.employer,
            title=experience.title,
            start_date=experience.start_date.isoformat() if experience.start_date else None,
            end_date=experience.end_date.isoformat() if experience.end_date else None,
            location=experience.location,
            description=experience.description,
            created_at=experience.created_at.isoformat(),
        )


# --- Calendars -----------------------------------------------------------------


class CalendarIn(Schema):
    """Create-calendar request body; `code` must be unique; `weekend_days` defaults to [5, 6]."""

    code: str
    name: str
    is_default: bool = False
    weekend_days: list[int] | None = None


class CalendarPatch(Schema):
    """Edit-calendar request body; an omitted field leaves the existing value unchanged."""

    code: str | None = None
    name: str | None = None
    is_default: bool | None = None
    weekend_days: list[int] | None = None


class CalendarOut(Schema):
    id: str
    code: str
    name: str
    is_default: bool
    weekend_days: list[int]
    holiday_count: int
    created_at: str

    @classmethod
    def of(cls, calendar) -> CalendarOut:
        count = getattr(calendar, "holiday_count", None)
        if count is None:
            count = calendar.holidays.count()
        return cls(
            id=str(calendar.id),
            code=calendar.code,
            name=calendar.name,
            is_default=calendar.is_default,
            weekend_days=calendar.weekend_days,
            holiday_count=count,
            created_at=calendar.created_at.isoformat(),
        )


class HolidayIn(Schema):
    """Add-holiday request body; `date` must be unique within the calendar."""

    date: date
    name: str


class HolidayOut(Schema):
    id: str
    calendar_id: str
    date: str
    name: str
    created_at: str

    @classmethod
    def of(cls, holiday) -> HolidayOut:
        return cls(
            id=str(holiday.id),
            calendar_id=str(holiday.calendar_id),
            date=holiday.date.isoformat(),
            name=holiday.name,
            created_at=holiday.created_at.isoformat(),
        )


# --- Leave types -----------------------------------------------------------------


class LeaveTypeFields(Schema):
    code: str
    name: str
    paid: bool = True
    requires_approval: bool = True
    accrual_rate: Decimal = Decimal("0")
    accrual_period: AccrualPeriod = AccrualPeriod.NONE
    carryover_cap: Decimal | None = None
    max_balance: Decimal | None = None
    allow_negative: bool = False
    probation_allowance: Decimal = Decimal("0")


class LeaveTypeIn(LeaveTypeFields):
    """Create-leave-type request body; `code` must be unique."""


class LeaveTypePatch(Schema):
    """Edit-leave-type request body; an omitted field leaves the existing value unchanged. `paid`
    is deliberately absent — it is fixed at creation (changing it would corrupt balances of existing
    approved requests); make a new leave type to switch paid/unpaid."""

    code: str | None = None
    name: str | None = None
    requires_approval: bool | None = None
    accrual_rate: Decimal | None = None
    accrual_period: AccrualPeriod | None = None
    carryover_cap: Decimal | None = None
    max_balance: Decimal | None = None
    allow_negative: bool | None = None
    probation_allowance: Decimal | None = None
    is_active: bool | None = None


class LeaveTypeOut(Schema):
    id: str
    code: str
    name: str
    paid: bool
    requires_approval: bool
    accrual_rate: str
    accrual_period: AccrualPeriod
    carryover_cap: str | None
    max_balance: str | None
    allow_negative: bool
    probation_allowance: str
    is_active: bool
    created_at: str

    @classmethod
    def of(cls, leave_type) -> LeaveTypeOut:
        return cls(
            id=str(leave_type.id),
            code=leave_type.code,
            name=leave_type.name,
            paid=leave_type.paid,
            requires_approval=leave_type.requires_approval,
            accrual_rate=str(leave_type.accrual_rate),
            accrual_period=leave_type.accrual_period,
            carryover_cap=(
                str(leave_type.carryover_cap) if leave_type.carryover_cap is not None else None
            ),
            max_balance=(
                str(leave_type.max_balance) if leave_type.max_balance is not None else None
            ),
            allow_negative=leave_type.allow_negative,
            probation_allowance=str(leave_type.probation_allowance),
            is_active=leave_type.is_active,
            created_at=leave_type.created_at.isoformat(),
        )


# --- Leave requests --------------------------------------------------------------


class LeaveRequestIn(Schema):
    """Create-leave-request body; `employee_id` is honored only for hr.employee.manage callers."""

    leave_type_code: str
    start_date: date
    end_date: date
    start_half: bool = False
    end_half: bool = False
    employee_id: UUID | None = None
    reason: str = ""


class LeaveDecisionIn(Schema):
    """Decision-note body for reject."""

    note: str = ""


class LeaveRequestOut(Schema):
    id: str
    employee_id: str
    leave_type_code: str
    start_date: str
    end_date: str
    start_half: bool
    end_half: bool
    working_days: str
    status: LeaveStatus
    reason: str
    decided_by: str | None
    decided_at: str | None
    created_at: str

    @classmethod
    def of(cls, leave_request) -> LeaveRequestOut:
        return cls(
            id=str(leave_request.id),
            employee_id=str(leave_request.employee_id),
            leave_type_code=leave_request.leave_type.code,
            start_date=leave_request.start_date.isoformat(),
            end_date=leave_request.end_date.isoformat(),
            start_half=leave_request.start_half,
            end_half=leave_request.end_half,
            working_days=str(leave_request.working_days),
            status=leave_request.status,
            reason=leave_request.reason,
            decided_by=str(leave_request.decided_by) if leave_request.decided_by else None,
            decided_at=(
                leave_request.decided_at.isoformat() if leave_request.decided_at else None
            ),
            created_at=leave_request.created_at.isoformat(),
        )


# --- Accrual + balances ----------------------------------------------------------


class AccrualRunIn(Schema):
    """Run-accrual request body; `period_key` is caller-supplied and opaque."""

    leave_type_id: UUID
    period_key: str
    as_of: date


class AccrualRunOut(Schema):
    granted: int


class AccrualRunRowOut(Schema):
    id: str
    leave_type_id: str
    leave_type_code: str
    period_key: str
    as_of: str
    granted: int
    actor_id: str | None
    created_at: str

    @classmethod
    def of(cls, run) -> AccrualRunRowOut:
        return cls(
            id=str(run.id),
            leave_type_id=str(run.leave_type_id),
            leave_type_code=run.leave_type.code,
            period_key=run.period_key,
            as_of=run.as_of.isoformat(),
            granted=run.granted,
            actor_id=str(run.actor_id) if run.actor_id else None,
            created_at=run.created_at.isoformat(),
        )


class LeaveBalanceOut(Schema):
    id: str
    employee_id: str
    leave_type_id: str
    year: int
    balance: str

    @classmethod
    def of(cls, balance) -> LeaveBalanceOut:
        return cls(
            id=str(balance.id),
            employee_id=str(balance.employee_id),
            leave_type_id=str(balance.leave_type_id),
            year=balance.year,
            balance=str(balance.balance),
        )


# --- Policies --------------------------------------------------------------------


class HrPolicyIn(Schema):
    """Create-policy request body; `code` must be unique."""

    code: str
    name: str
    version: str = "1"
    body: str = ""


class HrPolicyPatch(Schema):
    """Edit-policy request body; an omitted field leaves the existing value unchanged."""

    code: str | None = None
    name: str | None = None
    version: str | None = None
    body: str | None = None
    is_active: bool | None = None


class HrPolicyOut(Schema):
    id: str
    code: str
    name: str
    version: str
    body: str
    is_active: bool
    created_at: str

    @classmethod
    def of(cls, policy) -> HrPolicyOut:
        return cls(
            id=str(policy.id),
            code=policy.code,
            name=policy.name,
            version=policy.version,
            body=policy.body,
            is_active=policy.is_active,
            created_at=policy.created_at.isoformat(),
        )


class PolicyAckOut(Schema):
    id: str
    policy_id: str
    employee_id: str
    version: str
    created_at: str

    @classmethod
    def of(cls, ack) -> PolicyAckOut:
        return cls(
            id=str(ack.id),
            policy_id=str(ack.policy_id),
            employee_id=str(ack.employee_id),
            version=ack.version,
            created_at=ack.created_at.isoformat(),
        )


# --- Checklist templates --------------------------------------------------------


class ChecklistTemplateItemIn(Schema):
    """Add-template-item request body."""

    order: int = 0
    label: str
    assignee_role: str = ""


class ChecklistTemplateItemOut(Schema):
    id: str
    template_id: str
    order: int
    label: str
    assignee_role: str

    @classmethod
    def of(cls, item) -> ChecklistTemplateItemOut:
        return cls(
            id=str(item.id),
            template_id=str(item.template_id),
            order=item.order,
            label=item.label,
            assignee_role=item.assignee_role,
        )


class ChecklistTemplateIn(Schema):
    """Create-checklist-template request body."""

    name: str
    trigger: ChecklistTrigger


class ChecklistTemplatePatch(Schema):
    """Edit-checklist-template request body; an omitted field leaves the value unchanged."""

    name: str | None = None
    trigger: ChecklistTrigger | None = None
    is_active: bool | None = None


class ChecklistTemplateOut(Schema):
    id: str
    name: str
    trigger: ChecklistTrigger
    is_active: bool
    created_at: str
    items: list[ChecklistTemplateItemOut]

    @classmethod
    def of(cls, template) -> ChecklistTemplateOut:
        return cls(
            id=str(template.id),
            name=template.name,
            trigger=template.trigger,
            is_active=template.is_active,
            created_at=template.created_at.isoformat(),
            items=[
                ChecklistTemplateItemOut.of(i) for i in template.items.order_by("order")
            ],
        )


# --- Checklist runs ---------------------------------------------------------------


class ChecklistItemOut(Schema):
    id: str
    run_id: str
    order: int
    label: str
    assignee_role: str
    status: str
    completed_by: str | None
    completed_at: str | None

    @classmethod
    def of(cls, item) -> ChecklistItemOut:
        return cls(
            id=str(item.id),
            run_id=str(item.run_id),
            order=item.order,
            label=item.label,
            assignee_role=item.assignee_role,
            status=item.status,
            completed_by=str(item.completed_by) if item.completed_by else None,
            completed_at=item.completed_at.isoformat() if item.completed_at else None,
        )


class ChecklistRunOut(Schema):
    id: str
    employee_id: str
    template_id: str
    trigger: ChecklistTrigger
    status: str
    created_at: str
    items: list[ChecklistItemOut]

    @classmethod
    def of(cls, run) -> ChecklistRunOut:
        return cls(
            id=str(run.id),
            employee_id=str(run.employee_id),
            template_id=str(run.template_id),
            trigger=run.trigger,
            status=run.status,
            created_at=run.created_at.isoformat(),
            items=[ChecklistItemOut.of(i) for i in run.items.order_by("order")],
        )


# --- Documents ---------------------------------------------------------------


class DocumentFields(Schema):
    kind: str
    name: str
    issued_date: date | None = None
    expiry_date: date | None = None
    file_ref: str = ""


class DocumentIn(DocumentFields):
    """Add-document request body."""


class DocumentPatch(Schema):
    """Edit-document request body; an omitted field leaves the existing value unchanged."""

    kind: str | None = None
    name: str | None = None
    issued_date: date | None = None
    expiry_date: date | None = None
    file_ref: str | None = None


class DocumentOut(Schema):
    id: str
    employee_id: str
    kind: str
    name: str
    issued_date: str | None
    expiry_date: str | None
    file_ref: str
    created_at: str

    @classmethod
    def of(cls, document) -> DocumentOut:
        return cls(
            id=str(document.id),
            employee_id=str(document.employee_id),
            kind=document.kind,
            name=document.name,
            issued_date=document.issued_date.isoformat() if document.issued_date else None,
            expiry_date=document.expiry_date.isoformat() if document.expiry_date else None,
            file_ref=document.file_ref,
            created_at=document.created_at.isoformat(),
        )


# --- Cases ---------------------------------------------------------------------


class CaseIn(Schema):
    """Open-case request body."""

    employee_id: UUID
    kind: CaseKind
    subject: str
    notes: str = ""


class CasePatch(Schema):
    """Edit-case request body; an omitted field leaves the existing value unchanged."""

    subject: str | None = None
    kind: CaseKind | None = None
    notes: str | None = None
    status: CaseStatus | None = None


class CaseOut(Schema):
    id: str
    employee_id: str
    kind: str
    subject: str
    notes: str
    status: str
    opened_by: str | None
    created_at: str
    closed_at: str | None

    @classmethod
    def of(cls, case, include_notes: bool) -> CaseOut:
        """Serialize a case; `notes` is only emitted when `include_notes` (`hr.case.read`)."""
        return cls(
            id=str(case.id),
            employee_id=str(case.employee_id),
            kind=case.kind,
            subject=case.subject,
            notes=case.notes if include_notes else "",
            status=case.status,
            opened_by=str(case.opened_by) if case.opened_by else None,
            created_at=case.created_at.isoformat(),
            closed_at=case.closed_at.isoformat() if case.closed_at else None,
        )


# --- Probation -------------------------------------------------------------------


class ProbationRowOut(Schema):
    employee_id: str
    name: str
    probation_end: str

    @classmethod
    def of(cls, employee) -> ProbationRowOut:
        return cls(
            employee_id=str(employee.id),
            name=employee.display_label,
            probation_end=employee.probation_end.isoformat(),
        )


# --- Reports ---------------------------------------------------------------------


class HeadcountRowOut(Schema):
    key: str | None
    count: int


class TurnoverOut(Schema):
    hires: int
    terminations: int
    net: int


class TenureOut(Schema):
    employee_count: int
    average_days: int
    buckets: dict


class LeaveUtilizationRowOut(Schema):
    leave_type_code: str
    total_balance: str
    approved_days: str


class BankAccountIn(Schema):
    bank_name: str
    account_title: str
    account_number: str = ""
    iban: str = ""
    is_primary: bool = False


class BankAccountPatch(Schema):
    bank_name: str | None = None
    account_title: str | None = None
    account_number: str | None = None
    iban: str | None = None
    is_primary: bool | None = None


class BankAccountOut(Schema):
    id: str
    bank_name: str
    account_title: str
    account_number: str
    iban: str
    is_primary: bool
    is_approved: bool
    approved_by: str | None
    approved_at: str | None

    @classmethod
    def of(cls, a) -> "BankAccountOut":
        return cls(
            id=str(a.id),
            bank_name=a.bank_name,
            account_title=a.account_title,
            account_number=a.account_number,
            iban=a.iban,
            is_primary=a.is_primary,
            is_approved=a.is_approved,
            approved_by=str(a.approved_by) if a.approved_by else None,
            approved_at=a.approved_at.isoformat() if a.approved_at else None,
        )


class PayAccountOut(Schema):
    id: str
    bank_name: str
    account_title: str
    account_number: str
    iban: str
    is_primary: bool


class PayDetailsOut(Schema):
    employee_id: str
    national_id: str
    accounts: list[PayAccountOut]

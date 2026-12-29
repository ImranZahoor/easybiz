from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from django.db.models import Count, Q, Sum

from easybiz.modules.hr.enums import EmployeeStatus, LeaveStatus
from easybiz.modules.hr.models import (
    AccrualGrant,
    AccrualRun,
    Calendar,
    Case,
    ChecklistItem,
    ChecklistRun,
    ChecklistTemplate,
    ChecklistTemplateItem,
    Contract,
    CustomField,
    Document,
    Cadre,
    DocumentKind,
    Education,
    Employee,
    EmployeeBankAccount,
    Grade,
    EmploymentEvent,
    Experience,
    Holiday,
    LeaveBalance,
    LeaveRequest,
    LeaveType,
    Policy,
    PolicyAck,
    Position,
)


def list_grades() -> list[Grade]:
    return list(Grade.objects.order_by("level", "code"))


def get_grade(grade_id: UUID) -> Grade | None:
    return Grade.objects.filter(id=grade_id).first()


def grade_code_exists(code: str) -> bool:
    return Grade.objects.filter(code=code).exists()


def list_cadres() -> list["Cadre"]:
    return list(Cadre.objects.order_by("code"))


def get_cadre(cadre_id: UUID) -> "Cadre | None":
    return Cadre.objects.filter(id=cadre_id).first()


def cadre_code_exists(code: str) -> bool:
    return Cadre.objects.filter(code=code).exists()


def list_document_kinds() -> list["DocumentKind"]:
    return list(DocumentKind.objects.order_by("name"))


def get_document_kind(kind_id: UUID) -> "DocumentKind | None":
    return DocumentKind.objects.filter(id=kind_id).first()


def document_kind_name_exists(name: str) -> bool:
    return DocumentKind.objects.filter(name=name).exists()


def list_positions() -> list[Position]:
    return list(Position.objects.select_related("grade", "cadre").order_by("title"))


def get_position(position_id: UUID) -> Position | None:
    return Position.objects.select_related("grade", "cadre").filter(id=position_id).first()


def position_code_exists(code: str) -> bool:
    return Position.objects.filter(code=code).exists()


def list_employees() -> list[Employee]:
    return list(Employee.objects.order_by("employee_no"))


def get_employee(employee_id: UUID) -> Employee | None:
    return Employee.objects.select_related("position__grade").filter(id=employee_id).first()


def employee_for_user(user_id: UUID) -> Employee | None:
    return Employee.objects.select_related("position__grade").filter(user_id=user_id).first()


def report_ids_for_manager(manager_employee_id: UUID) -> set[UUID]:
    """Transitive reports of `manager_employee_id` via `manager_id`, cycle-safe."""
    children: dict[UUID, list[UUID]] = {}
    for emp_id, mgr_id in Employee.objects.values_list("id", "manager_id"):
        if mgr_id is not None:
            children.setdefault(mgr_id, []).append(emp_id)
    visited: set[UUID] = set()
    queue = list(children.get(manager_employee_id, []))
    while queue:
        emp_id = queue.pop()
        if emp_id in visited:
            continue
        visited.add(emp_id)
        queue.extend(children.get(emp_id, []))
    visited.discard(manager_employee_id)
    return visited


def employees_by_ids(ids) -> list[Employee]:
    if not ids:
        return []
    return list(Employee.objects.filter(id__in=ids).order_by("employee_no"))


def leave_requests_for_employees(
    ids, status: str | None = None
) -> list[LeaveRequest]:
    if not ids:
        return []
    qs = LeaveRequest.objects.select_related("leave_type").filter(employee_id__in=ids)
    if status is not None:
        qs = qs.filter(status=status)
    return list(qs.order_by("-created_at"))


def list_bank_accounts(employee_id: UUID) -> list["EmployeeBankAccount"]:
    return list(
        EmployeeBankAccount.objects.filter(employee_id=employee_id).order_by("-is_primary", "created_at")
    )


def approved_bank_accounts(employee_id: UUID) -> list["EmployeeBankAccount"]:
    return list(
        EmployeeBankAccount.objects.filter(employee_id=employee_id, is_approved=True).order_by(
            "-is_primary", "created_at"
        )
    )


def list_active(on: date, org_unit_id: UUID | None = None) -> list[Employee]:
    """Employees still active on ``on``: not terminated, or terminated after ``on``."""
    qs = Employee.objects.select_related("position__grade").filter(
        ~Q(status=EmployeeStatus.TERMINATED.value) | Q(termination_date__gt=on)
    )
    if org_unit_id is not None:
        qs = qs.filter(org_unit_id=org_unit_id)
    return list(qs.order_by("employee_no"))


def employee_labels(employee_ids) -> dict[str, str]:
    """Map employee ids to display labels in one query; unknown ids are absent."""
    ids = {str(eid) for eid in employee_ids}
    return {str(e.id): e.display_label for e in Employee.objects.filter(id__in=ids)}


def employee_no_exists(employee_no: str) -> bool:
    return Employee.objects.filter(employee_no=employee_no).exists()


def user_id_in_use(user_id: UUID) -> bool:
    """Whether a live (non-terminated) employee is already linked to this user."""
    return (
        Employee.objects.filter(user_id=user_id)
        .exclude(status=EmployeeStatus.TERMINATED.value)
        .exists()
    )


def list_custom_fields() -> list[CustomField]:
    return list(CustomField.objects.order_by("order", "label"))


def custom_field_key_exists(key: str) -> bool:
    return CustomField.objects.filter(key=key).exists()


def list_education(employee_id: UUID) -> list[Education]:
    return list(Education.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_education(employee_id: UUID, education_id: UUID) -> Education | None:
    return Education.objects.filter(id=education_id, employee_id=employee_id).first()


def list_experience(employee_id: UUID) -> list[Experience]:
    return list(Experience.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_experience(employee_id: UUID, experience_id: UUID) -> Experience | None:
    return Experience.objects.filter(id=experience_id, employee_id=employee_id).first()


def list_contracts(employee_id: UUID) -> list[Contract]:
    return list(Contract.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_contract(employee_id: UUID, contract_id: UUID) -> Contract | None:
    return Contract.objects.filter(id=contract_id, employee_id=employee_id).first()


def employee_history(employee_id: UUID) -> list[EmploymentEvent]:
    return list(EmploymentEvent.objects.filter(employee_id=employee_id).order_by("-created_at"))


def list_leave_types() -> list[LeaveType]:
    return list(LeaveType.objects.order_by("name"))


def get_leave_type(leave_type_id: UUID) -> LeaveType | None:
    return LeaveType.objects.filter(id=leave_type_id).first()


def leave_type_by_code(code: str) -> LeaveType | None:
    return LeaveType.objects.filter(code=code).first()


def leave_type_code_exists(code: str) -> bool:
    return LeaveType.objects.filter(code=code).exists()


def list_calendars() -> list[Calendar]:
    return list(Calendar.objects.annotate(holiday_count=Count("holidays")).order_by("name"))


def get_calendar(calendar_id: UUID) -> Calendar | None:
    return Calendar.objects.filter(id=calendar_id).first()


def default_calendar() -> Calendar | None:
    return Calendar.objects.filter(is_default=True).first()


def unpaid_leave_days(employee_id: UUID, start: date, end: date) -> Decimal:
    """Working-days of approved, unpaid-type leave for the employee, each request clipped to
    [start, end] and recomputed against the current default calendar (half-day aware)."""
    calendar = default_calendar() or Calendar(weekend_days=[])
    total = Decimal(0)
    requests = LeaveRequest.objects.filter(
        employee_id=employee_id,
        status=LeaveStatus.APPROVED.value,
        leave_type__paid=False,
        start_date__lte=end,
        end_date__gte=start,
    ).select_related("leave_type")
    for request in requests:
        clip_start = max(request.start_date, start)
        clip_end = min(request.end_date, end)
        if clip_end < clip_start:
            continue
        start_half = request.start_half and clip_start == request.start_date
        end_half = request.end_half and clip_end == request.end_date
        total += working_days(calendar, clip_start, clip_end, start_half=start_half, end_half=end_half)
    return total


def is_weekend(d: date) -> bool:
    cal = default_calendar()
    return bool(cal and d.weekday() in cal.weekend_days)


def is_holiday(d: date) -> bool:
    cal = default_calendar()
    return bool(cal and Holiday.objects.filter(calendar_id=cal.id, date=d).exists())


def approved_leave_on(employee_id: UUID, d: date) -> str | None:
    """The leave_type code if the employee has an approved leave covering `d`, else None."""
    request = (
        LeaveRequest.objects.filter(
            employee_id=employee_id, status=LeaveStatus.APPROVED.value, start_date__lte=d, end_date__gte=d
        ).select_related("leave_type").first()
    )
    return request.leave_type.code if request else None


def working_days_in(start: date, end: date) -> Decimal:
    """Net working days in [start, end] per the default calendar (LOP daily-rate denominator)."""
    if end < start:
        return Decimal(0)
    return working_days(default_calendar() or Calendar(weekend_days=[]), start, end)


def calendar_code_exists(code: str) -> bool:
    return Calendar.objects.filter(code=code).exists()


def list_holidays(calendar_id: UUID) -> list[Holiday]:
    return list(Holiday.objects.filter(calendar_id=calendar_id).order_by("date"))


def get_holiday(calendar_id: UUID, holiday_id: UUID) -> Holiday | None:
    return Holiday.objects.filter(id=holiday_id, calendar_id=calendar_id).first()


def holiday_date_exists(calendar_id: UUID, on: date) -> bool:
    return Holiday.objects.filter(calendar_id=calendar_id, date=on).exists()


def get_balance(employee_id: UUID, leave_type_id: UUID, year: int) -> LeaveBalance | None:
    return LeaveBalance.objects.filter(
        employee_id=employee_id, leave_type_id=leave_type_id, year=year
    ).first()


def list_leave_requests(
    employee_id: UUID | None = None, status: str | None = None
) -> list[LeaveRequest]:
    qs = LeaveRequest.objects.select_related("leave_type")
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if status is not None:
        qs = qs.filter(status=status)
    return list(qs.order_by("-created_at"))


def get_leave_request(request_id: UUID) -> LeaveRequest | None:
    return (
        LeaveRequest.objects.select_related("employee", "leave_type")
        .filter(id=request_id)
        .first()
    )


def overlapping_requests(
    employee_id: UUID, start: date, end: date, exclude_id: UUID | None = None
) -> list[LeaveRequest]:
    """Pending/approved requests for the employee whose [start_date, end_date] intersects."""
    qs = LeaveRequest.objects.filter(
        employee_id=employee_id,
        status__in=[LeaveStatus.PENDING.value, LeaveStatus.APPROVED.value],
        start_date__lte=end,
        end_date__gte=start,
    )
    if exclude_id is not None:
        qs = qs.exclude(id=exclude_id)
    return list(qs)


def list_checklist_templates(
    trigger: str | None = None, active_only: bool = False
) -> list[ChecklistTemplate]:
    qs = ChecklistTemplate.objects.all()
    if trigger is not None:
        qs = qs.filter(trigger=trigger)
    if active_only:
        qs = qs.filter(is_active=True)
    return list(qs.order_by("name"))


def get_checklist_template(template_id: UUID) -> ChecklistTemplate | None:
    return ChecklistTemplate.objects.filter(id=template_id).first()


def active_templates_for(trigger: str) -> list[ChecklistTemplate]:
    return list(ChecklistTemplate.objects.filter(is_active=True, trigger=trigger))


def list_template_items(template_id: UUID) -> list[ChecklistTemplateItem]:
    return list(
        ChecklistTemplateItem.objects.filter(template_id=template_id).order_by("order")
    )


def get_template_item(template_id: UUID, item_id: UUID) -> ChecklistTemplateItem | None:
    return ChecklistTemplateItem.objects.filter(id=item_id, template_id=template_id).first()


def list_checklist_runs(employee_id: UUID) -> list[ChecklistRun]:
    return list(
        ChecklistRun.objects.filter(employee_id=employee_id)
        .prefetch_related("items")
        .order_by("created_at")
    )


def get_run_item(run_id: UUID, item_id: UUID) -> ChecklistItem | None:
    return ChecklistItem.objects.filter(id=item_id, run_id=run_id).first()


def run_exists(employee_id: UUID, template_id: UUID) -> bool:
    return ChecklistRun.objects.filter(employee_id=employee_id, template_id=template_id).exists()


def grant_exists(balance_id: UUID, period_key: str) -> bool:
    return AccrualGrant.objects.filter(balance_id=balance_id, period_key=period_key).exists()


def list_accrual_runs() -> list[AccrualRun]:
    return list(AccrualRun.objects.select_related("leave_type").order_by("-created_at"))


def list_balances(
    employee_id: UUID | None = None, year: int | None = None
) -> list[LeaveBalance]:
    qs = LeaveBalance.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if year is not None:
        qs = qs.filter(year=year)
    return list(qs.order_by("employee_id", "leave_type_id"))


def list_documents(employee_id: UUID) -> list[Document]:
    return list(Document.objects.filter(employee_id=employee_id).order_by("created_at"))


def get_document(employee_id: UUID, document_id: UUID) -> Document | None:
    return Document.objects.filter(id=document_id, employee_id=employee_id).first()


def expiring_documents(within_days: int, today: date) -> list[Document]:
    """Documents with `expiry_date` in `[today, today + within_days]`."""
    return list(
        Document.objects.filter(
            expiry_date__isnull=False,
            expiry_date__gte=today,
            expiry_date__lte=today + timedelta(days=within_days),
        ).order_by("expiry_date")
    )


def list_policies(active_only: bool = False) -> list[Policy]:
    qs = Policy.objects.all()
    if active_only:
        qs = qs.filter(is_active=True)
    return list(qs.order_by("name"))


def get_policy(policy_id: UUID) -> Policy | None:
    return Policy.objects.filter(id=policy_id).first()


def policy_code_exists(code: str) -> bool:
    return Policy.objects.filter(code=code).exists()


def list_acks(policy_id: UUID | None = None, employee_id: UUID | None = None) -> list[PolicyAck]:
    qs = PolicyAck.objects.all()
    if policy_id is not None:
        qs = qs.filter(policy_id=policy_id)
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("created_at"))


def list_cases(employee_id: UUID | None = None, status: str | None = None) -> list[Case]:
    qs = Case.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if status is not None:
        qs = qs.filter(status=status)
    return list(qs.order_by("created_at"))


def get_case(case_id: UUID) -> Case | None:
    return Case.objects.filter(id=case_id).first()


_HEADCOUNT_FIELDS = {"status": "status", "org_unit": "org_unit_id", "position": "position_id"}


def headcount(group_by: str, active_only: bool = False) -> list[dict]:
    """Employee counts grouped by `status`, `org_unit_id`, or `position_id`. `active_only` excludes
    terminated employees (for a current-headcount view)."""
    field = _HEADCOUNT_FIELDS[group_by]
    qs = Employee.objects.all()
    if active_only:
        qs = qs.filter(~Q(status=EmployeeStatus.TERMINATED.value))
    rows = qs.values(field).annotate(count=Count("id")).order_by(field)
    return [
        {"key": str(row[field]) if row[field] is not None else None, "count": row["count"]}
        for row in rows
    ]


def turnover(start: date, end: date) -> dict:
    """Hires and terminations with `hire_date`/`termination_date` in `[start, end]`."""
    hires = Employee.objects.filter(hire_date__gte=start, hire_date__lte=end).count()
    terminations = Employee.objects.filter(
        termination_date__isnull=False, termination_date__gte=start, termination_date__lte=end
    ).count()
    return {"hires": hires, "terminations": terminations, "net": hires - terminations}


_Q2 = Decimal("0.01")


def tenure(today: date) -> dict:
    """Active-employee tenure stats: average days since hire, bucketed by tenure length."""
    buckets = {"<1y": 0, "1-3y": 0, "3-5y": 0, "5y+": 0}
    total_days = 0
    count = 0
    active = Employee.objects.filter(~Q(status=EmployeeStatus.TERMINATED.value))
    for hire_date in active.values_list("hire_date", flat=True):
        days = (today - hire_date).days
        total_days += days
        count += 1
        if days < 365:
            buckets["<1y"] += 1
        elif days < 1095:
            buckets["1-3y"] += 1
        elif days < 1825:
            buckets["3-5y"] += 1
        else:
            buckets["5y+"] += 1
    average_days = round(total_days / count) if count else 0
    return {"employee_count": count, "average_days": average_days, "buckets": buckets}


def leave_utilization(year: int) -> list[dict]:
    """Per leave type: summed balance and summed approved `working_days` for `year`."""
    balances = {
        row["leave_type__code"]: row["total"]
        for row in LeaveBalance.objects.filter(year=year)
        .values("leave_type__code")
        .annotate(total=Sum("balance"))
    }
    approved = {
        row["leave_type__code"]: row["total"]
        for row in LeaveRequest.objects.filter(
            status=LeaveStatus.APPROVED.value, start_date__year=year
        )
        .values("leave_type__code")
        .annotate(total=Sum("working_days"))
    }
    codes = sorted(set(balances) | set(approved))
    return [
        {
            "leave_type_code": code,
            "total_balance": str(balances.get(code, Decimal("0")).quantize(_Q2)),
            "approved_days": str(approved.get(code, Decimal("0")).quantize(_Q2)),
        }
        for code in codes
    ]


def probation_ending(within_days: int, today: date) -> list[Employee]:
    """Active employees whose `probation_end` falls in `[today, today + within_days]`."""
    return list(
        Employee.objects.filter(
            probation_end__isnull=False,
            probation_end__gte=today,
            probation_end__lte=today + timedelta(days=within_days),
        )
        .exclude(status=EmployeeStatus.TERMINATED.value)
        .order_by("probation_end")
    )


def working_days(
    calendar: Calendar,
    start: date,
    end: date,
    start_half: bool = False,
    end_half: bool = False,
) -> Decimal:
    """Working days in `[start, end]` per `calendar`'s weekends/holidays; half-day aware.

    Imports `HrError` from `commands` inside the function body (rather than at module
    level) to avoid a circular import, since `commands.py` imports this module.
    """
    from easybiz.modules.hr.commands import HrError

    if end < start:
        raise HrError("end before start", 422)
    holidays = set(Holiday.objects.filter(calendar_id=calendar.id).values_list("date", flat=True))
    weekends = set(calendar.weekend_days)

    def counts(d: date) -> bool:
        return d.weekday() not in weekends and d not in holidays

    count = 0
    d = start
    while d <= end:
        if counts(d):
            count += 1
        d += timedelta(days=1)

    result = Decimal(count)
    if start == end:
        if (start_half or end_half) and counts(start):
            result -= Decimal("0.5")
        return result
    if start_half and counts(start):
        result -= Decimal("0.5")
    if end_half and counts(end):
        result -= Decimal("0.5")
    return result

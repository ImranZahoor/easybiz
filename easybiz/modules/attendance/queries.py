from datetime import date
from uuid import UUID

from django.db.models import Q

from decimal import Decimal

from django.db.models import Count, Sum

from easybiz.modules.attendance.models import (
    AttendanceDay,
    Device,
    EmployeeBadge,
    EmployeeShift,
    RosterEntry,
    Shift,
)


def device(device_id: UUID) -> Device | None:
    return Device.objects.filter(id=device_id).first()


def all_devices() -> list[Device]:
    return list(Device.objects.order_by("code"))


def all_badges() -> list[EmployeeBadge]:
    return list(EmployeeBadge.objects.order_by("badge"))


def unmatched_punches():
    from easybiz.modules.attendance.models import Punch
    return list(Punch.objects.filter(employee_id__isnull=True).order_by("-punched_at")[:200])


def all_punches(employee_id=None, device_id=None):
    from easybiz.modules.attendance.models import Punch
    qs = Punch.objects.all()
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if device_id is not None:
        qs = qs.filter(device_id=device_id)
    return list(qs.order_by("-punched_at")[:300])


def all_shifts() -> list[Shift]:
    return list(Shift.objects.order_by("code"))


def days_for(employee_id, start: date, end: date):
    qs = AttendanceDay.objects.filter(work_date__gte=start, work_date__lte=end)
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    return list(qs.order_by("-work_date"))


def all_regularizations(status: str | None = None):
    from easybiz.modules.attendance.models import RegularizationRequest
    qs = RegularizationRequest.objects.all()
    if status is not None:
        qs = qs.filter(status=status)
    return list(qs.order_by("-created_at"))


def overtime_days(status=None, employee_id=None, start: date | None = None, end: date | None = None):
    """Days carrying overtime or an overtime decision, newest first — the approval queue."""
    from easybiz.modules.attendance.enums import OvertimeStatus
    qs = AttendanceDay.objects.filter(Q(overtime_minutes__gt=0) | ~Q(overtime_status=OvertimeStatus.NONE.value))
    if status is not None:
        qs = qs.filter(overtime_status=status)
    if employee_id is not None:
        qs = qs.filter(employee_id=employee_id)
    if start is not None:
        qs = qs.filter(work_date__gte=start)
    if end is not None:
        qs = qs.filter(work_date__lte=end)
    return list(qs.order_by("-work_date"))


def department_overtime(org_unit_id):
    from easybiz.modules.attendance.models import DepartmentOvertimePolicy
    return DepartmentOvertimePolicy.objects.filter(org_unit_id=org_unit_id).first()


def employee_overtime(employee_id):
    from easybiz.modules.attendance.models import EmployeeOvertimePolicy
    return EmployeeOvertimePolicy.objects.filter(employee_id=employee_id).first()


def resolve_badge(device_id: UUID, employee_ref: str) -> UUID | None:
    """The employee a device's local badge maps to — a device-specific mapping wins over a global one."""
    badge = (
        EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id=device_id).first()
        or EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id__isnull=True).first()
    )
    return badge.employee_id if badge else None


def schedule_for(employee_id: UUID, start: date, end: date) -> list[dict]:
    """The resolved shift for each date in the range: a roster override, else the effective default,
    else off. Returns [{work_date, shift, source}] with source in roster/default/off. Range capped
    at 366 days so an open-ended request can't scan forever."""
    from datetime import timedelta

    if end < start:
        return []
    end = min(end, start + timedelta(days=366))
    out: list[dict] = []
    day = start
    while day <= end:
        roster = RosterEntry.objects.filter(employee_id=employee_id, work_date=day).first()
        if roster is not None:
            out.append({"work_date": day, "shift": Shift.objects.filter(id=roster.shift_id).first(), "source": "roster"})
        else:
            default = (
                EmployeeShift.objects.filter(employee_id=employee_id, effective_from__lte=day)
                .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=day))
                .order_by("-effective_from").first()
            )
            shift = Shift.objects.filter(id=default.shift_id).first() if default is not None else None
            out.append({"work_date": day, "shift": shift, "source": "default" if shift is not None else "off"})
        day += timedelta(days=1)
    return out


def shift_for(employee_id: UUID, work_date: date) -> Shift | None:
    """The shift governing an employee on a date: a roster override, else the effective default, else None."""
    roster = RosterEntry.objects.filter(employee_id=employee_id, work_date=work_date).first()
    if roster is not None:
        return Shift.objects.filter(id=roster.shift_id).first()
    default = (
        EmployeeShift.objects.filter(employee_id=employee_id, effective_from__lte=work_date)
        .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=work_date))
        .order_by("-effective_from").first()
    )
    return Shift.objects.filter(id=default.shift_id).first() if default is not None else None


def _days(employee_id: UUID, start: date, end: date):
    return AttendanceDay.objects.filter(employee_id=employee_id, work_date__gte=start, work_date__lte=end)


def worked_days(employee_id: UUID, start: date, end: date) -> Decimal:
    return Decimal(_days(employee_id, start, end).filter(worked_minutes__gt=0).count())


def worked_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    minutes = _days(employee_id, start, end).aggregate(s=Sum("worked_minutes"))["s"] or 0
    return Decimal(minutes) / Decimal(60)


def overtime_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    minutes = _days(employee_id, start, end).aggregate(s=Sum("overtime_minutes"))["s"] or 0
    return Decimal(minutes) / Decimal(60)


def late_count(employee_id: UUID, start: date, end: date) -> int:
    return _days(employee_id, start, end).filter(late_minutes__gt=0).aggregate(c=Count("id"))["c"]


def unpaid_absence_days(employee_id: UUID, start: date, end: date) -> Decimal:
    """Scheduled days the employee was absent (status 'absent' — not leave/holiday/weekend)."""
    from easybiz.modules.attendance.enums import DayStatus
    return Decimal(_days(employee_id, start, end).filter(status=DayStatus.ABSENT.value).count())


def approved_overtime_hours(employee_id: UUID, start: date, end: date) -> Decimal:
    from easybiz.modules.attendance.enums import OvertimeStatus
    minutes = _days(employee_id, start, end).filter(
        overtime_status=OvertimeStatus.APPROVED.value
    ).aggregate(s=Sum("approved_overtime_minutes"))["s"] or 0
    return Decimal(minutes) / Decimal(60)


def overtime_eligible(employee_id: UUID) -> bool:
    """Employee override wins; else the department (org-unit) flag; else not eligible (opt-in)."""
    from easybiz.core.contracts import EmployeeProvider
    from easybiz.core.kernel import capabilities
    from easybiz.modules.attendance.models import DepartmentOvertimePolicy, EmployeeOvertimePolicy

    override = EmployeeOvertimePolicy.objects.filter(employee_id=employee_id).first()
    if override is not None:
        return override.eligible
    provider = capabilities.get(EmployeeProvider, optional=True)
    employee = provider.get(employee_id) if provider else None
    if employee is not None and employee.org_unit_id is not None:
        dept = DepartmentOvertimePolicy.objects.filter(org_unit_id=employee.org_unit_id).first()
        if dept is not None:
            return dept.eligible
    return False

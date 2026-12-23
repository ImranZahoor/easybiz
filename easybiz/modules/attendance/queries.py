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


def resolve_badge(device_id: UUID, employee_ref: str) -> UUID | None:
    """The employee a device's local badge maps to — a device-specific mapping wins over a global one."""
    badge = (
        EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id=device_id).first()
        or EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id__isnull=True).first()
    )
    return badge.employee_id if badge else None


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

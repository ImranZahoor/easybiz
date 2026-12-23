from datetime import date
from uuid import UUID

from django.db.models import Q

from easybiz.modules.attendance.models import Device, EmployeeBadge, EmployeeShift, RosterEntry, Shift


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

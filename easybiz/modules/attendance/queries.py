from uuid import UUID

from easybiz.modules.attendance.models import Device, EmployeeBadge


def device(device_id: UUID) -> Device | None:
    return Device.objects.filter(id=device_id).first()


def resolve_badge(device_id: UUID, employee_ref: str) -> UUID | None:
    """The employee a device's local badge maps to — a device-specific mapping wins over a global one."""
    badge = (
        EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id=device_id).first()
        or EmployeeBadge.objects.filter(badge=employee_ref, active=True, device_id__isnull=True).first()
    )
    return badge.employee_id if badge else None

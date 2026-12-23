from django.core.management import call_command
from django_tenants.utils import tenant_context

from easybiz.modules.attendance.enums import DayStatus
from easybiz.modules.attendance.models import AttendanceDay


def test_demo_seed_resolves_days(synced, provision):
    tenant = provision(slug="adem", modules=("attendance",))
    call_command("seed_attendance_demo", "adem")
    with tenant_context(tenant):
        days = AttendanceDay.objects.filter(status=DayStatus.PRESENT.value)
        assert days.count() == 6  # 2 employees × 3 days
        assert all(d.worked_minutes > 0 for d in days)


def test_demo_seed_idempotent(synced, provision):
    tenant = provision(slug="adem2", modules=("attendance",))
    call_command("seed_attendance_demo", "adem2")
    call_command("seed_attendance_demo", "adem2")
    with tenant_context(tenant):
        assert AttendanceDay.objects.count() == 6

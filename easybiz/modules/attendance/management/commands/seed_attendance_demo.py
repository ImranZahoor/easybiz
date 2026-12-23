import uuid
from datetime import date, datetime, time, timezone

from django.core.management.base import BaseCommand, CommandError
from django_tenants.utils import get_tenant_model, tenant_context

from easybiz.core.kernel import state
from easybiz.modules.attendance.enums import PunchDirection
from easybiz.modules.attendance.models import Device, EmployeeBadge, EmployeeShift, Shift
from easybiz.modules.attendance.resolver import resolve_day
from easybiz.modules.attendance.types import PunchIn
from easybiz.modules.attendance import commands

DAYS = [date(2026, 11, 2), date(2026, 11, 3), date(2026, 11, 4)]


def seed_demo(tenant) -> bool:
    with tenant_context(tenant):
        if Device.objects.filter(code="demo-door").exists():
            return False
        device = Device.objects.create(code="demo-door", name="Demo door", kind="biometric")
        shift = Shift.objects.filter(code="general").first() or Shift.objects.create(
            code="general", name="General", start_time=time(9, 0), end_time=time(17, 0), expected_minutes=480)
        for i in (1, 2):
            emp = uuid.uuid4()
            EmployeeBadge.objects.create(employee_id=emp, badge=f"BADGE-{i}", device_id=None)
            EmployeeShift.objects.create(employee_id=emp, shift_id=shift.id, effective_from=date(2026, 1, 1))
            items = []
            for d in DAYS:
                in_h = 9 if i == 1 else 9  # employee 2 arrives on time too; employee 1 a bit late below
                items.append(PunchIn(employee_ref=f"BADGE-{i}", punched_at=datetime(d.year, d.month, d.day, in_h, 20 if i == 1 else 0, tzinfo=timezone.utc),
                                     direction=PunchDirection.IN.value, source_key=f"demo:{i}:{d}:in", raw={}))
                items.append(PunchIn(employee_ref=f"BADGE-{i}", punched_at=datetime(d.year, d.month, d.day, 17, 30 if i == 2 else 0, tzinfo=timezone.utc),
                                     direction=PunchDirection.OUT.value, source_key=f"demo:{i}:{d}:out", raw={}))
            commands.ingest_punches(device, items)  # resolves affected days inline
    return True


class Command(BaseCommand):
    help = "Seed a demo attendance dataset (a device, badges, a shift, punches → resolved days)."

    def add_arguments(self, parser):
        parser.add_argument("slug")

    def handle(self, *args, **options):
        tenant = get_tenant_model().objects.filter(slug=options["slug"]).first()
        if tenant is None:
            raise CommandError(f"no tenant with slug {options['slug']!r}")
        if not state.is_enabled(tenant, "attendance"):
            raise CommandError(f"attendance is not enabled for {options['slug']!r}")
        self.stdout.write("done" if seed_demo(tenant) else "already seeded")

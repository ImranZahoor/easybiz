from datetime import date

from django.core.management.base import BaseCommand
from django_tenants.utils import schema_context

from easybiz.core.tenancy.models import Tenant
from easybiz.modules.attendance.models import Punch
from easybiz.modules.attendance.resolver import attendance_date, resolve_day


class Command(BaseCommand):
    help = "Re-resolve AttendanceDay rows for a tenant over a date range."

    def add_arguments(self, parser):
        parser.add_argument("schema")
        parser.add_argument("start")  # YYYY-MM-DD
        parser.add_argument("end")

    def handle(self, *args, **options):
        start = date.fromisoformat(options["start"])
        end = date.fromisoformat(options["end"])
        tenant = Tenant.objects.get(schema_name=options["schema"])
        with schema_context(tenant.schema_name):
            pairs = set()
            for employee_id, punched_at in Punch.objects.filter(
                employee_id__isnull=False, punched_at__date__gte=start, punched_at__date__lte=end
            ).values_list("employee_id", "punched_at"):
                pairs.add((employee_id, attendance_date(employee_id, punched_at)))
            for employee_id, work_date in pairs:
                resolve_day(employee_id, work_date)
        self.stdout.write(f"resolved {len(pairs)} attendance day(s)")

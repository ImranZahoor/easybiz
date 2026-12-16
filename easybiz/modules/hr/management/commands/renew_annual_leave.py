from datetime import date

from django.core.management.base import BaseCommand
from django_tenants.utils import get_tenant_model, tenant_context

from easybiz.core.kernel import state
from easybiz.modules.hr import commands


class Command(BaseCommand):
    """Refresh paid annual leave entitlements for the current year, with carryover (run yearly)."""

    def handle(self, *args, **options) -> None:
        today = date.today()
        for tenant in get_tenant_model().objects.exclude(schema_name="public"):
            if not state.is_enabled(tenant, "hr"):
                continue
            with tenant_context(tenant):
                renewed = commands.renew_annual_leave(today)
            self.stdout.write(f"{tenant.slug}: {renewed} annual renewals")

import logging
import time

from django.core.management.base import BaseCommand
from django_tenants.utils import get_public_schema_name, schema_context

from easybiz.core.notifications.service import process_due_deliveries, process_due_schedules
from easybiz.core.tenancy.models import Tenant

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """Deliver due notifications for every active tenant (polling; mirrors run_dispatcher)."""

    def add_arguments(self, parser) -> None:
        parser.add_argument("--once", action="store_true")
        parser.add_argument("--interval", type=int, default=5)

    def handle(self, *args, **options) -> None:
        public = get_public_schema_name()
        while True:
            schemas = list(
                Tenant.objects.filter(is_active=True)
                .exclude(schema_name=public)
                .values_list("schema_name", flat=True)
            )
            for schema in schemas:
                # Isolate per tenant: one tenant's failure must not stop the sweep or the daemon.
                try:
                    with schema_context(schema):
                        process_due_schedules()
                        process_due_deliveries()
                except Exception:
                    logger.exception("notification delivery failed for tenant %s", schema)
            if options["once"]:
                break
            time.sleep(options["interval"])

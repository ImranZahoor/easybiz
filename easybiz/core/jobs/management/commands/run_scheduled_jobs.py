import logging
import time

from django.core.management.base import BaseCommand
from django.utils import timezone
from django_tenants.utils import get_public_schema_name, schema_context

from easybiz.core.jobs.service import process_due_jobs
from easybiz.core.tenancy.models import Tenant

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """Run due scheduled jobs for every active tenant (polling; mirrors run_notifications)."""

    def add_arguments(self, parser) -> None:
        parser.add_argument("--once", action="store_true")
        parser.add_argument("--interval", type=int, default=30)

    def handle(self, *args, **options) -> None:
        public = get_public_schema_name()
        while True:
            schemas = list(
                Tenant.objects.filter(is_active=True)
                .exclude(schema_name=public)
                .values_list("schema_name", flat=True)
            )
            for schema in schemas:
                try:
                    with schema_context(schema):
                        process_due_jobs(timezone.now())
                except Exception:
                    logger.exception("scheduled jobs failed for tenant %s", schema)
            if options["once"]:
                break
            time.sleep(options["interval"])

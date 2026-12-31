from __future__ import annotations

import datetime as dt
import logging

from easybiz.core.jobs import registry
from easybiz.core.jobs.models import ScheduledJob

logger = logging.getLogger(__name__)


def process_due_jobs(now: dt.datetime) -> list[str]:
    """Run every active job whose next_run has passed; one failure never stops the sweep.

    Each run advances next_run (recurring) or deactivates the job (one-shot) before the next
    sweep, so a given `now` fires a job at most once.
    """
    ran: list[str] = []
    due = ScheduledJob.objects.filter(is_active=True, next_run__lte=now).order_by("next_run")
    for job in due:
        fn = registry.get_job(job.job_type)
        if fn is None:
            logger.warning("no handler registered for job %s", job.job_type)
            continue
        try:
            fn(job)
            job.status = "ok"
            job.last_error = ""
        except Exception as exc:  # a tenant's job must not crash the sweep
            logger.exception("scheduled job %s failed", job.job_type)
            job.status = "error"
            job.last_error = str(exc)
        job.last_run = now
        if job.interval_seconds:
            job.next_run = now + dt.timedelta(seconds=job.interval_seconds)
        else:
            job.is_active = False
        job.save(update_fields=["status", "last_error", "last_run", "next_run", "is_active"])
        ran.append(job.job_type)
    return ran

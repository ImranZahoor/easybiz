import datetime as dt

from django.utils import timezone
from django_tenants.utils import tenant_context

from easybiz.core.jobs import registry, service
from easybiz.core.jobs.models import ScheduledJob


def test_due_job_fires_once_and_records(synced, provision):
    tenant = provision(slug="job1", modules=())
    fired = []
    registry.register_job("test.oneshot", lambda job: fired.append(job.id))
    now = timezone.now()
    with tenant_context(tenant):
        job = ScheduledJob.objects.create(job_type="test.oneshot", next_run=now - dt.timedelta(minutes=1))
        ran = service.process_due_jobs(now)
        assert ran == ["test.oneshot"]
        job.refresh_from_db()
        assert job.status == "ok" and job.last_run is not None and job.is_active is False
        # second sweep at same now does not re-fire a one-shot
        assert service.process_due_jobs(now) == []
    assert fired == [job.id]


def test_recurring_reschedules_and_failure_is_recorded(synced, provision):
    tenant = provision(slug="job2", modules=())
    registry.register_job("test.recurring", lambda job: None)
    def boom(job):
        raise RuntimeError("nope")
    registry.register_job("test.boom", boom)
    now = timezone.now()
    with tenant_context(tenant):
        rec = ScheduledJob.objects.create(
            job_type="test.recurring", next_run=now - dt.timedelta(seconds=1), interval_seconds=3600)
        bad = ScheduledJob.objects.create(job_type="test.boom", next_run=now - dt.timedelta(seconds=1))
        service.process_due_jobs(now)  # must not raise despite boom
        rec.refresh_from_db()
        bad.refresh_from_db()
        assert rec.is_active and rec.next_run > now  # rescheduled
        assert bad.status == "error" and "nope" in bad.last_error

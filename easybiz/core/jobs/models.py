import uuid

from django.db import models


class ScheduledJob(models.Model):
    """A due-time job run by the polling command; recurring when interval_seconds is set."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    job_type = models.CharField(max_length=100)
    next_run = models.DateTimeField()
    interval_seconds = models.PositiveIntegerField(null=True, blank=True)
    last_run = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, default="pending")
    last_error = models.TextField(blank=True, default="")
    payload = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "jobs_scheduled_job"
        indexes = [models.Index(fields=["is_active", "next_run"])]

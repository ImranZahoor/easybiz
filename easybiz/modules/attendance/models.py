import uuid

from django.db import models

from easybiz.modules.attendance.enums import DeviceKind, PunchDirection


class Device(models.Model):
    """A registered capture source (barcode reader, biometric unit, API integration)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=16, choices=DeviceKind.choices(), default=DeviceKind.API.value)
    location = models.CharField(max_length=200, blank=True, default="")
    active = models.BooleanField(default=True)
    api_key_id = models.UUIDField(null=True, blank=True)  # the issued iam.ApiKey (by value, not an FK)
    created_at = models.DateTimeField(auto_now_add=True)


class EmployeeBadge(models.Model):
    """Maps a device-local identifier (card/finger id) to an employee; device_id null = all devices."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    badge = models.CharField(max_length=80)
    device_id = models.UUIDField(null=True, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["badge", "device_id"], name="uniq_badge_per_device")
        ]


class Punch(models.Model):
    """A raw, immutable clock event; source_key dedupes re-sent punches."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    device_id = models.UUIDField(db_index=True)
    employee_ref = models.CharField(max_length=80)
    employee_id = models.UUIDField(null=True, blank=True, db_index=True)
    punched_at = models.DateTimeField()
    direction = models.CharField(max_length=8, choices=PunchDirection.choices(), default=PunchDirection.UNKNOWN.value)
    source_key = models.CharField(max_length=200, unique=True)
    raw = models.JSONField(default=dict, blank=True)
    ingested_at = models.DateTimeField(auto_now_add=True)

import uuid

from django.db import models

from easybiz.core.notifications.enums import DeliveryStatus


class Notification(models.Model):
    """One in-app notification for one user (the bell's source of truth)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField()
    kind = models.CharField(max_length=100)
    title = models.CharField(max_length=300)
    body = models.TextField(blank=True, default="")
    link = models.CharField(max_length=300, blank=True, default="")
    data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notif_notification"
        indexes = [
            models.Index(fields=["user_id", "read_at"]),
            models.Index(fields=["user_id", "-created_at"]),
        ]


class ChannelConfig(models.Model):
    """Per-tenant configuration for one delivery channel; `secret_enc` is Fernet-encrypted."""

    channel = models.CharField(max_length=60, unique=True)
    is_enabled = models.BooleanField(default=False)
    config = models.JSONField(default=dict, blank=True)
    secret_enc = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notif_channel_config"


class Delivery(models.Model):
    """One queued send of a notification over an async channel (email, …). In-app is synchronous
    and does not use this ledger."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    notification_id = models.UUIDField(null=True, blank=True)
    channel = models.CharField(max_length=60)
    target = models.CharField(max_length=320)
    status = models.CharField(max_length=20, choices=DeliveryStatus.choices(), default=DeliveryStatus.PENDING)
    attempts = models.IntegerField(default=0)
    next_attempt_at = models.DateTimeField(auto_now_add=True)
    scheduled_for = models.DateTimeField(null=True, blank=True)
    digest_key = models.CharField(max_length=200, null=True, blank=True)
    last_error = models.TextField(blank=True, default="")
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notif_delivery"
        indexes = [
            models.Index(fields=["status", "next_attempt_at"]),
            models.Index(fields=["digest_key"]),
        ]


class Preference(models.Model):
    """A user's channel selection for a notification kind; kind '*' is the user-level default."""

    user_id = models.UUIDField(db_index=True)
    kind = models.CharField(max_length=100)
    channels = models.JSONField(default=list, blank=True)
    cadence = models.CharField(max_length=20, default="immediate")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notif_preference"
        unique_together = ("user_id", "kind")


class NotificationTemplate(models.Model):
    """A per-tenant subject/body override for a (kind, channel, locale); defaults live in code."""

    kind = models.CharField(max_length=100)
    channel = models.CharField(max_length=60)
    locale = models.CharField(max_length=20, blank=True, default="")
    subject = models.CharField(max_length=300)
    body = models.TextField(blank=True, default="")
    html_body = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notif_template"
        unique_together = ("kind", "channel", "locale")


class Webhook(models.Model):
    """A tenant endpoint subscribed to notification kinds; `secret_enc` is Fernet-encrypted."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    url = models.CharField(max_length=500)
    secret_enc = models.TextField(blank=True, default="")
    kinds = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notif_webhook"


class Schedule(models.Model):
    """A per-tenant recurring notification: emits `kind` to `recipients` on a repeat."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=100)
    recipients = models.JSONField(default=dict)
    context = models.JSONField(default=dict, blank=True)
    frequency = models.CharField(max_length=20)
    hour = models.PositiveSmallIntegerField(default=0)
    weekday = models.PositiveSmallIntegerField(null=True, blank=True)
    day = models.PositiveSmallIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    next_run_at = models.DateTimeField(null=True, blank=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notif_schedule"

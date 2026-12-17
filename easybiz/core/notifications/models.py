import uuid

from django.db import models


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

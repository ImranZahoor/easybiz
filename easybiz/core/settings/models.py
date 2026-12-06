import uuid

from django.db import models


class Setting(models.Model):
    """A namespaced, typed tenant setting (or an org-unit override of one)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    namespace = models.CharField(max_length=100)
    key = models.CharField(max_length=100)
    value = models.JSONField()
    scope = models.CharField(max_length=20, default="tenant")
    org_unit_id = models.UUIDField(null=True, blank=True)
    updated_by = models.UUIDField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = (("namespace", "key", "scope", "org_unit_id"),)

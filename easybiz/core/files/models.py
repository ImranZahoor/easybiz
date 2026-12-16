import uuid

from django.db import models

from easybiz.core.files.enums import FileStatus


class File(models.Model):
    """Metadata for one stored file; the bytes live in the configured `files` storage backend."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    storage_key = models.CharField(max_length=400)
    name = models.CharField(max_length=300)
    size = models.BigIntegerField()
    mime = models.CharField(max_length=150)
    sha256 = models.CharField(max_length=64)
    owner_module = models.CharField(max_length=60)
    owner_type = models.CharField(max_length=60)
    owner_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(
        max_length=10, choices=FileStatus.choices(), default=FileStatus.AVAILABLE.value
    )
    created_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["owner_module", "owner_type", "owner_id"])]

import uuid

from django.db import models


class DocumentTemplate(models.Model):
    """A per-tenant HTML override for a registered document type (keyed by the type's `key`). When
    absent, the type's code-default template is used."""

    key = models.CharField(max_length=100, unique=True)
    body = models.TextField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "report_document_template"


class SavedReport(models.Model):
    """A saved ad-hoc builder configuration (a stored spec over one dataset), re-runnable by anyone
    who can read the underlying dataset. Tenant-shared."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    dataset_key = models.CharField(max_length=100)
    spec = models.JSONField(default=dict)
    created_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "report_saved_report"

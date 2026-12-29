from django.db import models


class DocumentTemplate(models.Model):
    """A per-tenant HTML override for a registered document type (keyed by the type's `key`). When
    absent, the type's code-default template is used."""

    key = models.CharField(max_length=100, unique=True)
    body = models.TextField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "report_document_template"

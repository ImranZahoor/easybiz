from django.db import models


class NumberSequence(models.Model):
    """Per-tenant config (and, for gapless, the counter) for one document type's numbers."""

    doc_type = models.CharField(max_length=60, unique=True)
    format = models.CharField(max_length=120)
    padding = models.PositiveSmallIntegerField(default=0)
    current_value = models.BigIntegerField(default=0)
    reset_period = models.CharField(max_length=10, default="none")
    period_key = models.CharField(max_length=10, blank=True, default="")
    gapless = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "numbering_sequence"


class NumberAllocation(models.Model):
    """A recorded (doc_type, key) → number, for idempotent re-issuance."""

    doc_type = models.CharField(max_length=60)
    key = models.CharField(max_length=200)
    number = models.CharField(max_length=160)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "numbering_allocation"
        constraints = [
            models.UniqueConstraint(fields=["doc_type", "key"], name="uniq_numbering_allocation")
        ]

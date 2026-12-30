import uuid

from django.db import models

MONEY = {"max_digits": 19, "decimal_places": 4}


class Rate(models.Model):
    """An effective-dated piece-rate for a production operation (by `operation_code`). A rate change is
    a new effective-dated row; the operation identity + unit live in the production module."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    operation_code = models.CharField(max_length=40)
    rate = models.DecimalField(**MONEY)  # per one operation unit
    effective_from = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_rate"
        constraints = [
            models.UniqueConstraint(fields=["operation_code", "effective_from"], name="uniq_piecework_rate_code_from")
        ]


class LineSplit(models.Model):
    """How a line's (org unit's) collective piece pay is split among its members. Default equal when a
    line has no row."""

    EQUAL = "equal"
    HOURS_WEIGHTED = "hours_weighted"
    ALLOCATION = [(EQUAL, "Equal"), (HOURS_WEIGHTED, "Hours-weighted")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_unit_id = models.UUIDField(unique=True)
    allocation_method = models.CharField(max_length=20, choices=ALLOCATION, default=EQUAL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_linesplit"

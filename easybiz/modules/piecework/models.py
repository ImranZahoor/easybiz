import uuid

from django.db import models

MONEY = {"max_digits": 19, "decimal_places": 4}


class Operation(models.Model):
    """An effective-dated piece-rate operation (e.g. stitch-collar) with a per-unit rate. A rate
    change is a new effective-dated row; `code` is the stable key referenced by production + payroll."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=200)
    rate = models.DecimalField(**MONEY)
    effective_from = models.DateField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_operation"
        constraints = [
            models.UniqueConstraint(fields=["code", "effective_from"], name="uniq_piecework_op_code_from")
        ]


class ProductionEntry(models.Model):
    """A unit of production logged for a worker + operation on a date. Uniform idempotent shape
    (unique `source_key`) so manual entry and a future production module ingest the same way."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_production_entry"


class WorkedHours(models.Model):
    """Worked hours logged for a piece worker on a date — the minimum-wage/OT hours source when the
    worker isn't on the attendance module. Same idempotent shape as ProductionEntry."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField(db_index=True)
    hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)  # regular hours (excludes OT)
    overtime_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_worked_hours"

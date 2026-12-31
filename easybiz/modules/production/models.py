import uuid

from django.db import models

MONEY = {"max_digits": 19, "decimal_places": 4}


class Operation(models.Model):
    """A production task (e.g. stitch-collar) with its unit of measure. Identity only — the pay rate
    lives in the piecework module. `code` is the stable key referenced by production and rates."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    unit = models.CharField(max_length=20, default="piece")  # piece / dozen / bundle …
    pieces_per_unit = models.DecimalField(max_digits=10, decimal_places=2, default=1)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_operation"


class ProductionEntry(models.Model):
    """Production logged for a worker + operation on a date. Idempotent `source_key` so manual entry
    and a future ingest adaptor count a replayed record once."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_entry"


class TeamProduction(models.Model):
    """Collective production logged against a line (an org unit). Split among the unit's members at pay
    time by the piecework module. A line is an org-tree unit — no separate roster."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_unit_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_team_production"


class TeamRejection(models.Model):
    """Pieces rejected at QC from a line's (org unit's) collective output — netted out of team output,
    so it lowers the line pool and every member's share. Deleting a row un-rejects it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_unit_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    reason = models.CharField(max_length=200, blank=True, default="")
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_team_rejection"


class Rejection(models.Model):
    """Pieces rejected at QC for a worker + operation on a production day — netted out of accepted
    output. Deleting a row un-rejects it (passed rework)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    reason = models.CharField(max_length=200, blank=True, default="")
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_rejection"


class WorkedHours(models.Model):
    """Worked hours logged for a worker on a date — the hours source for the minimum-wage make-up / OT
    / idle pay when the worker isn't on the attendance module."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField(db_index=True)
    hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)  # regular productive hours (excludes OT)
    overtime_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    idle_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)  # non-productive (rest/wait/setup)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "production_worked_hours"

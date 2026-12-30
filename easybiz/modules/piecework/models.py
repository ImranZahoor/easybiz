import uuid

from django.db import models

MONEY = {"max_digits": 19, "decimal_places": 4}


class Operation(models.Model):
    """An effective-dated piece-rate operation (e.g. stitch-collar) with a per-unit rate. A rate
    change is a new effective-dated row; `code` is the stable key referenced by production + payroll."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=200)
    rate = models.DecimalField(**MONEY)  # per one `unit`
    unit = models.CharField(max_length=20, default="piece")  # piece / dozen / bundle …
    pieces_per_unit = models.DecimalField(max_digits=10, decimal_places=2, default=1)  # for normalized-pieces reporting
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


class Team(models.Model):
    """A group of workers paid on collective output (a line/bundle). The team's piece pay is split
    among its members by `allocation_method`. `code` is the stable key."""

    EQUAL = "equal"
    HOURS_WEIGHTED = "hours_weighted"
    ALLOCATION = [(EQUAL, "Equal"), (HOURS_WEIGHTED, "Hours-weighted")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    allocation_method = models.CharField(max_length=20, choices=ALLOCATION, default=EQUAL)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_team"


class TeamMember(models.Model):
    """Effective-dated membership of a worker in a team. A member counts for a period when their
    window overlaps it; `effective_to` null = open-ended."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="members")
    employee_id = models.UUIDField(db_index=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_team_member"


class TeamProduction(models.Model):
    """Collective production logged against a team (team x operation x qty x day). Same idempotent
    shape as ProductionEntry; split among members at pay time."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="production")
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_team_production"


class Rejection(models.Model):
    """Pieces rejected at QC for a worker + operation on a production day — netted out of piece pay
    (pay on accepted output). `work_date` is the production day so the rejected count is valued at the
    same effective rate as the pieces it cancels. Deleting a row un-rejects it (passed rework)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    operation_code = models.CharField(max_length=40)
    quantity = models.DecimalField(**MONEY)
    work_date = models.DateField(db_index=True)
    reason = models.CharField(max_length=200, blank=True, default="")
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_rejection"


class WorkedHours(models.Model):
    """Worked hours logged for a piece worker on a date — the minimum-wage/OT hours source when the
    worker isn't on the attendance module. Same idempotent shape as ProductionEntry."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField(db_index=True)
    hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)  # regular productive hours (excludes OT)
    overtime_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    idle_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)  # non-productive (rest/wait/setup)
    source_key = models.CharField(max_length=200, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "piecework_worked_hours"

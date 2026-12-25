import uuid

from django.db import models

from easybiz.modules.attendance.enums import (
    DaySource,
    DayStatus,
    DeviceKind,
    OvertimeStatus,
    PunchDirection,
    RegularizationStatus,
)


class Device(models.Model):
    """A registered capture source (barcode reader, biometric unit, API integration)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=16, choices=DeviceKind.choices(), default=DeviceKind.API.value)
    location = models.CharField(max_length=200, blank=True, default="")
    active = models.BooleanField(default=True)
    api_key_id = models.UUIDField(null=True, blank=True)  # the issued iam.ApiKey (by value, not an FK)
    created_at = models.DateTimeField(auto_now_add=True)


class EmployeeBadge(models.Model):
    """Maps a device-local identifier (card/finger id) to an employee; device_id null = all devices."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    badge = models.CharField(max_length=80)
    device_id = models.UUIDField(null=True, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["badge", "device_id"], name="uniq_badge_per_device")
        ]


class Punch(models.Model):
    """A raw, immutable clock event; source_key dedupes re-sent punches."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    device_id = models.UUIDField(db_index=True)
    employee_ref = models.CharField(max_length=80)
    employee_id = models.UUIDField(null=True, blank=True, db_index=True)
    punched_at = models.DateTimeField()
    direction = models.CharField(max_length=8, choices=PunchDirection.choices(), default=PunchDirection.UNKNOWN.value)
    source_key = models.CharField(max_length=200, unique=True)
    raw = models.JSONField(default=dict, blank=True)
    ingested_at = models.DateTimeField(auto_now_add=True)


class Shift(models.Model):
    """A work schedule: expected window + grace + break, for late/short/overtime derivation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    start_time = models.TimeField()
    end_time = models.TimeField()
    crosses_midnight = models.BooleanField(default=False)
    break_minutes = models.PositiveIntegerField(default=0)
    grace_in_minutes = models.PositiveIntegerField(default=0)
    grace_out_minutes = models.PositiveIntegerField(default=0)
    expected_minutes = models.PositiveIntegerField(default=0)
    min_overtime_minutes = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)


class EmployeeShift(models.Model):
    """An employee's effective-dated standing shift: assigned on joining, superseded by a new
    effective-dated row whenever it changes (the latest effective date in force wins)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    shift_id = models.UUIDField()
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee_id", "effective_from"], name="uniq_empshift_emp_from")
        ]


class RosterEntry(models.Model):
    """A per-date shift assignment that overrides the employee's default shift."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField()
    shift_id = models.UUIDField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee_id", "work_date"], name="uniq_roster_emp_date")
        ]


class AttendanceDay(models.Model):
    """The resolved daily attendance for an employee: derived from punches + shift + calendar."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField()
    first_in = models.DateTimeField(null=True, blank=True)
    last_out = models.DateTimeField(null=True, blank=True)
    worked_minutes = models.PositiveIntegerField(default=0)
    shift_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=DayStatus.choices(), default=DayStatus.ABSENT.value)
    late_minutes = models.PositiveIntegerField(default=0)
    early_leave_minutes = models.PositiveIntegerField(default=0)
    short_minutes = models.PositiveIntegerField(default=0)
    overtime_minutes = models.PositiveIntegerField(default=0)
    source = models.CharField(max_length=12, choices=DaySource.choices(), default=DaySource.DEVICE.value)
    finalized = models.BooleanField(default=False)
    resolved_at = models.DateTimeField(null=True, blank=True)
    overtime_status = models.CharField(max_length=10, choices=OvertimeStatus.choices(), default=OvertimeStatus.NONE.value)
    approved_overtime_minutes = models.PositiveIntegerField(default=0)
    decided_overtime_minutes = models.PositiveIntegerField(default=0)  # overtime_minutes snapshot at decision
    approved_by = models.UUIDField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["employee_id", "work_date"], name="uniq_attendanceday_emp_date")
        ]


class DepartmentOvertimePolicy(models.Model):
    """Overtime eligibility for everyone in a department (org unit)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_unit_id = models.UUIDField(unique=True)
    eligible = models.BooleanField(default=False)


class GradeOvertimePolicy(models.Model):
    """Overtime eligibility for everyone of a grade/designation (resolved below a per-employee
    override, above the department flag)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    grade = models.CharField(max_length=60, unique=True)
    eligible = models.BooleanField(default=False)


class EmployeeOvertimePolicy(models.Model):
    """Per-employee overtime-eligibility override (wins over the department flag)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(unique=True)
    eligible = models.BooleanField(default=False)


class RegularizationRequest(models.Model):
    """An employee's request to correct a day's attendance; approval overwrites the AttendanceDay."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee_id = models.UUIDField(db_index=True)
    work_date = models.DateField()
    requested_in = models.DateTimeField(null=True, blank=True)
    requested_out = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=300, blank=True, default="")
    status = models.CharField(max_length=10, choices=RegularizationStatus.choices(), default=RegularizationStatus.PENDING.value)
    workflow_request_id = models.UUIDField(null=True, blank=True)
    created_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

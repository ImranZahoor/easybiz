from datetime import timedelta

from django.db import IntegrityError, transaction

from easybiz.core.audit import service as audit
from easybiz.core.contracts import EmployeeProvider
from easybiz.core.errors import DomainError
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.core.workflow import service as workflow
from easybiz.modules.attendance import queries, resolver
from easybiz.modules.attendance.models import (
    AttendanceDay,
    DepartmentOvertimePolicy,
    GradeOvertimePolicy,
    Device,
    EmployeeBadge,
    EmployeeOvertimePolicy,
    EmployeeShift,
    Punch,
    RegularizationRequest,
    RosterEntry,
    Shift,
)
from easybiz.modules.attendance.enums import DaySource, DayStatus, DeviceKind, OvertimeStatus
from easybiz.modules.attendance.resolver import attendance_date, resolve_day

INGEST_PERMISSION = "attendance.punch.ingest"


class AttendanceError(DomainError):
    pass


def set_department_overtime(org_unit_id, eligible: bool) -> DepartmentOvertimePolicy:
    policy, _ = DepartmentOvertimePolicy.objects.update_or_create(
        org_unit_id=org_unit_id, defaults={"eligible": eligible})
    return policy


def set_employee_overtime(employee_id, eligible: bool) -> EmployeeOvertimePolicy:
    policy, _ = EmployeeOvertimePolicy.objects.update_or_create(
        employee_id=employee_id, defaults={"eligible": eligible})
    return policy


def set_grade_overtime(grade, eligible: bool) -> GradeOvertimePolicy:
    policy, _ = GradeOvertimePolicy.objects.update_or_create(grade=grade, defaults={"eligible": eligible})
    return policy


_POLICY_MODELS = {
    "department": (DepartmentOvertimePolicy, "org_unit_id"),
    "grade": (GradeOvertimePolicy, "grade"),
    "employee": (EmployeeOvertimePolicy, "employee_id"),
}


def set_overtime_policy(level: str, key, eligible) -> None:
    """Set a level's overtime eligibility, or clear it (eligible=None → delete the row → inherit).
    `level` is department/grade/employee; `key` is the org unit id / grade / employee id."""
    entry = _POLICY_MODELS.get(level)
    if entry is None:
        raise AttendanceError(f"unknown eligibility level {level!r}", 422)
    model, field = entry
    if eligible is None:
        model.objects.filter(**{field: key}).delete()
    else:
        model.objects.update_or_create(**{field: key}, defaults={"eligible": eligible})


def can_decide_overtime(day, actor_id, actor_perms) -> bool:
    """An actor may decide a day's overtime if they hold the approve permission or manage the employee."""
    if iam.has_permission(actor_perms, "attendance.overtime.approve"):
        return True
    provider = capabilities.get(EmployeeProvider, optional=True)
    employee = provider.get(day.employee_id) if provider else None
    if employee is None or employee.user_id is None:
        return False
    return actor_id in provider.manager_chain(employee.user_id, 1)


def approve_overtime(day_ids, actor_id, *, actor_perms=frozenset()) -> list[AttendanceDay]:
    """Approve each pending-overtime day the actor is authorised for; unauthorised/non-pending skipped."""
    acted = []
    for day in AttendanceDay.objects.filter(id__in=day_ids, overtime_status=OvertimeStatus.PENDING.value):
        if not can_decide_overtime(day, actor_id, actor_perms):
            continue
        day.overtime_status = OvertimeStatus.APPROVED.value
        day.approved_overtime_minutes = day.overtime_minutes
        day.decided_overtime_minutes = day.overtime_minutes
        day.approved_by = actor_id
        day.save(update_fields=["overtime_status", "approved_overtime_minutes", "decided_overtime_minutes", "approved_by"])
        audit.record(actor_id, "attendance.overtime.approved", entity="attendanceday", entity_id=str(day.id))
        acted.append(day)
    return acted


def reject_overtime(day_ids, actor_id, *, actor_perms=frozenset()) -> list[AttendanceDay]:
    """Reject each pending-overtime day the actor is authorised for; unauthorised/non-pending skipped."""
    acted = []
    for day in AttendanceDay.objects.filter(id__in=day_ids, overtime_status=OvertimeStatus.PENDING.value):
        if not can_decide_overtime(day, actor_id, actor_perms):
            continue
        day.overtime_status = OvertimeStatus.REJECTED.value
        day.approved_overtime_minutes = 0
        day.decided_overtime_minutes = day.overtime_minutes
        day.approved_by = actor_id
        day.save(update_fields=["overtime_status", "approved_overtime_minutes", "decided_overtime_minutes", "approved_by"])
        audit.record(actor_id, "attendance.overtime.rejected", entity="attendanceday", entity_id=str(day.id))
        acted.append(day)
    return acted


def create_device(data) -> Device:
    if Device.objects.filter(code=data.code).exists():
        raise AttendanceError(f"device {data.code!r} already exists", 409)
    return Device.objects.create(code=data.code, name=data.name, kind=data.kind, location=data.location)


def create_badge(data) -> EmployeeBadge:
    return EmployeeBadge.objects.create(employee_id=data.employee_id, badge=data.badge, device_id=data.device_id)


def create_shift(data) -> Shift:
    if Shift.objects.filter(code=data.code).exists():
        raise AttendanceError(f"shift {data.code!r} already exists", 409)
    return Shift.objects.create(**data.dict())


def set_roster(data) -> RosterEntry:
    entry, _ = RosterEntry.objects.update_or_create(
        employee_id=data.employee_id, work_date=data.work_date, defaults={"shift_id": data.shift_id})
    resolve_day(data.employee_id, data.work_date)
    return entry


def set_employee_shift(data) -> EmployeeShift:
    """Assign/change an employee's standing shift as a new effective-dated row. Any still-open earlier
    assignment is auto-closed the day before this one starts, so there is never more than one open
    (ongoing) assignment. One row per (employee, effective_from)."""
    if EmployeeShift.objects.filter(employee_id=data.employee_id, effective_from=data.effective_from).exists():
        raise AttendanceError(f"a shift assignment effective {data.effective_from} already exists", 409)
    with transaction.atomic():
        EmployeeShift.objects.filter(
            employee_id=data.employee_id, effective_to__isnull=True, effective_from__lt=data.effective_from
        ).update(effective_to=data.effective_from - timedelta(days=1))
        return EmployeeShift.objects.create(employee_id=data.employee_id, shift_id=data.shift_id,
                                            effective_from=data.effective_from, effective_to=data.effective_to)


def update_employee_shift(shift_id, data) -> EmployeeShift:
    assignment = EmployeeShift.objects.filter(id=shift_id).first()
    if assignment is None:
        raise AttendanceError("shift assignment not found", 404)
    assignment.shift_id = data.shift_id
    assignment.effective_from = data.effective_from
    assignment.effective_to = data.effective_to
    try:
        assignment.save(update_fields=["shift_id", "effective_from", "effective_to"])
    except IntegrityError:
        raise AttendanceError(f"a shift assignment effective {data.effective_from} already exists", 409)
    return assignment


def delete_employee_shift(shift_id) -> None:
    assignment = EmployeeShift.objects.filter(id=shift_id).first()
    if assignment is None:
        raise AttendanceError("shift assignment not found", 404)
    assignment.delete()


def edit_day(day_id, data, actor_id) -> AttendanceDay:
    day = AttendanceDay.objects.filter(id=day_id).first()
    if day is None:
        raise AttendanceError("attendance day not found", 404)
    shift = queries.shift_for(day.employee_id, day.work_date)
    late, early, short, overtime = resolver.derive_metrics(
        shift, day.work_date, data.first_in, data.last_out, data.worked_minutes)
    # Keep the overtime-approval state consistent with the (manually finalized) overtime, snapshot-keyed
    # the same way resolve_day does — so a correction never leaves a stale approval payroll would pay.
    ot_fields = resolver.overtime_decision(day, overtime, day.employee_id)
    day.first_in = data.first_in
    day.last_out = data.last_out
    day.worked_minutes = data.worked_minutes
    day.status = DayStatus.PRESENT.value if data.worked_minutes > 0 else DayStatus.ABSENT.value
    day.late_minutes, day.early_leave_minutes, day.short_minutes, day.overtime_minutes = late, early, short, overtime
    day.source = DaySource.MANUAL.value
    day.finalized = True
    for field, value in ot_fields.items():
        setattr(day, field, value)
    day.save(update_fields=["first_in", "last_out", "worked_minutes", "status", "late_minutes",
                            "early_leave_minutes", "short_minutes", "overtime_minutes", "source",
                            "finalized", *ot_fields.keys()])
    return day


def record_attendance(*, employee_id, work_date, first_in, last_out, actor_id):
    """Record a day's attendance by hand (no device): create the in/out punches via a 'manual'
    device and resolve the day through the normal pipeline, so manual entries carry the same
    late/short/overtime derivation as device ones. Re-recording a day replaces its manual punches."""
    device, _ = Device.objects.get_or_create(
        code="manual", defaults={"name": "Manual entry", "kind": DeviceKind.OTHER.value})
    prefix = f"manual:{employee_id}:{work_date.isoformat()}:"
    Punch.objects.filter(source_key__startswith=prefix).delete()
    for direction, punched_at in (("in", first_in), ("out", last_out)):
        if punched_at is None:
            continue
        Punch.objects.create(
            device_id=device.id, employee_ref="manual", employee_id=employee_id, punched_at=punched_at,
            direction=direction, source_key=f"{prefix}{direction}", raw={"manual_by": str(actor_id)})
    day = resolver.resolve_day(employee_id, work_date)
    if day.source != DaySource.MANUAL.value:
        day.source = DaySource.MANUAL.value
        day.save(update_fields=["source"])
    return day


def request_regularization(*, employee_id, work_date, requested_in, requested_out, reason, actor_id):
    """File a regularization request for an attendance day and open its approval workflow."""
    provider = capabilities.get(EmployeeProvider, optional=True)
    employee = provider.get(employee_id) if provider else None
    if employee is None or employee.user_id is None:
        raise AttendanceError("employee has no linked user to route the request", 422)
    with transaction.atomic():
        request = RegularizationRequest.objects.create(
            employee_id=employee_id, work_date=work_date, requested_in=requested_in,
            requested_out=requested_out, reason=reason, created_by=actor_id,
        )
        approval = workflow.submit(
            "attendance.regularization", entity_type="attendance.regularization", entity_id=request.id,
            submitted_by=employee.user_id,
            context={"work_date": work_date.isoformat(), "employee_id": str(employee_id)},
            notify=False,
        )
        request.workflow_request_id = approval.id
        request.save(update_fields=["workflow_request_id"])
    return request


def ingest_punches(device, items) -> int:
    """Create a Punch per item (resolving badge→employee), skipping any whose source_key already
    exists (idempotent re-sends). Returns the number newly created. Affected (employee, date)
    resolution is triggered by the caller once the resolver exists (plan task 8)."""
    created = 0
    affected: set[tuple] = set()
    for item in items:
        employee_id = queries.resolve_badge(device.id, item.employee_ref)
        try:
            with transaction.atomic():
                Punch.objects.create(
                    device_id=device.id, employee_ref=item.employee_ref, employee_id=employee_id,
                    punched_at=item.punched_at, direction=item.direction, source_key=item.source_key,
                    raw=item.raw or {},
                )
            created += 1
            if employee_id is not None:
                affected.add((employee_id, attendance_date(employee_id, item.punched_at)))
        except IntegrityError:
            continue  # duplicate source_key — already ingested
    for employee_id, work_date in affected:
        resolve_day(employee_id, work_date)
    return created


def issue_device_key(device, *, tenant, actor_id, actor_perms):
    """Mint a per-device API key carrying only the punch-ingest permission; stores it on the device.
    Returns (key, one-time secret) — the secret is shown once and never stored in clear."""
    if device.api_key_id is not None:
        iam.revoke_api_key(device.api_key_id, actor_id=actor_id)  # rotation revokes the prior key
    key, secret = iam.create_api_key(
        tenant, name=f"device:{device.code}", permissions=[INGEST_PERMISSION],
        creator_id=actor_id, creator_perms=actor_perms, scope="write",
    )
    device.api_key_id = key.id
    device.save(update_fields=["api_key_id"])
    return key, secret


def revoke_device_key(device, *, actor_id):
    """Revoke the device's current key (if any) and detach it."""
    if device.api_key_id is not None:
        iam.revoke_api_key(device.api_key_id, actor_id=actor_id)
        device.api_key_id = None
        device.save(update_fields=["api_key_id"])

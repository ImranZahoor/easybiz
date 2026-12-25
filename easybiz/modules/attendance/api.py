from datetime import date
from uuid import UUID

from ninja import Query, Router
from ninja.errors import HttpError
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.core.contracts import EmployeeProvider
from easybiz.core.iam import cache as iam_cache
from easybiz.core.kernel import capabilities
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.attendance import commands, queries
from easybiz.modules.attendance.auth import device_auth
from easybiz.modules.attendance.types import (
    BadgeIn,
    BadgeOut,
    DayEditIn,
    DayOut,
    DepartmentOvertimeIn,
    DeviceIn,
    DeviceOut,
    EmployeeOvertimeIn,
    EmployeeShiftIn,
    ManualAttendanceIn,
    IssuedKeyOut,
    OvertimeDayOut,
    OvertimeDecisionIn,
    PunchIn,
    PunchOut,
    RegularizationIn,
    RegularizationOut,
    EmployeeShiftOut,
    RosterIn,
    ShiftIn,
    ShiftOut,
)

router = Router()


# --- ingestion (machine) -----------------------------------------------------


@router.post("/punches", auth=device_auth, response=dict)
def ingest_punches(request, items: list[PunchIn]):
    """Device-authenticated normalized punch ingest (idempotent on source_key)."""
    device = queries.device(request.auth.device_id)
    return {"ingested": commands.ingest_punches(device, items)}


# --- devices -----------------------------------------------------------------


@router.get("/devices", auth=perm("attendance.device.read"), response=list[DeviceOut])
def list_devices(request):
    return [DeviceOut.of(d) for d in queries.all_devices()]


@router.post("/devices", auth=perm("attendance.device.manage"), response={201: DeviceOut})
def create_device(request, data: DeviceIn):
    return Status(201, DeviceOut.of(commands.create_device(data)))


@router.post("/devices/{device_id}/issue-key", auth=perm("attendance.device.manage"), response=IssuedKeyOut)
def issue_key(request, device_id: UUID):
    device = queries.device(device_id)
    if device is None:
        raise HttpError(404, "device not found")
    perms = iam_cache.cached_permissions_for(request.auth.id)
    _key, secret = commands.issue_device_key(device, tenant=request.tenant, actor_id=request.auth.id, actor_perms=perms)
    return IssuedKeyOut(secret=secret)


@router.post("/devices/{device_id}/revoke-key", auth=perm("attendance.device.manage"), response=DeviceOut)
def revoke_key(request, device_id: UUID):
    device = queries.device(device_id)
    if device is None:
        raise HttpError(404, "device not found")
    commands.revoke_device_key(device, actor_id=request.auth.id)
    return DeviceOut.of(device)


# --- badges + unmatched punches ---------------------------------------------


@router.get("/badges", auth=perm("attendance.badge.manage"), response=list[BadgeOut])
def list_badges(request):
    return [BadgeOut.of(b) for b in queries.all_badges()]


@router.post("/badges", auth=perm("attendance.badge.manage"), response={201: BadgeOut})
def create_badge(request, data: BadgeIn):
    return Status(201, BadgeOut.of(commands.create_badge(data)))


@router.get("/punches/unmatched", auth=perm("attendance.punch.read"), response=list[PunchOut])
def unmatched_punches(request):
    return [PunchOut.of(p) for p in queries.unmatched_punches()]


@router.get("/punches", auth=perm("attendance.punch.read"), response=list[PunchOut])
def list_punches(request, employee_id: UUID | None = Query(None), device_id: UUID | None = Query(None)):
    return [PunchOut.of(p) for p in queries.all_punches(employee_id, device_id)]


# --- shifts + roster ---------------------------------------------------------


@router.get("/shifts", auth=perm("attendance.shift.manage"), response=list[ShiftOut])
def list_shifts(request):
    return [ShiftOut.of(s) for s in queries.all_shifts()]


@router.post("/shifts", auth=perm("attendance.shift.manage"), response={201: ShiftOut})
def create_shift(request, data: ShiftIn):
    return Status(201, ShiftOut.of(commands.create_shift(data)))


@router.post("/roster", auth=perm("attendance.roster.manage"), response=dict)
def set_roster(request, data: RosterIn):
    commands.set_roster(data)
    return {"ok": True}


@router.get("/employee-shifts", auth=perm("attendance.roster.manage"), response=list[EmployeeShiftOut])
def list_employee_shifts(request, employee_id: UUID | None = Query(None)):
    return [EmployeeShiftOut.of(item) for item in queries.employee_shifts(employee_id)]


@router.post("/employee-shifts", auth=perm("attendance.roster.manage"), response={201: EmployeeShiftOut})
def set_employee_shift(request, data: EmployeeShiftIn):
    assignment = commands.set_employee_shift(data)
    return Status(201, EmployeeShiftOut.of({"row": assignment, "shift": queries.shift(assignment.shift_id)}))


@router.put("/employee-shifts/{shift_id}", auth=perm("attendance.roster.manage"), response=EmployeeShiftOut)
def update_employee_shift(request, shift_id: UUID, data: EmployeeShiftIn):
    assignment = commands.update_employee_shift(shift_id, data)
    return EmployeeShiftOut.of({"row": assignment, "shift": queries.shift(assignment.shift_id)})


@router.delete("/employee-shifts/{shift_id}", auth=perm("attendance.roster.manage"), response=dict)
def delete_employee_shift(request, shift_id: UUID):
    commands.delete_employee_shift(shift_id)
    return {"ok": True}


@router.get("/my-shifts", auth=perm("attendance.roster.read_own"), response=list[EmployeeShiftOut])
def my_shifts(request):
    """The caller's own standing-shift assignments — resolves the employee from the auth user, so a
    staff member can only ever see their own (no employee_id parameter is accepted)."""
    provider = capabilities.get(EmployeeProvider, optional=True)
    employee = provider.find_by_user(request.auth.id) if provider else None
    if employee is None:
        raise HttpError(404, "no employee is linked to your account")
    return [EmployeeShiftOut.of(item) for item in queries.employee_shifts(employee.id)]


# --- attendance days ---------------------------------------------------------


@router.get("/days", auth=perm("attendance.day.read"), response=list[DayOut])
def list_days(request, employee_id: UUID | None = Query(None),
              start: date = Query(...), end: date = Query(...)):
    return [DayOut.of(d) for d in queries.days_for(employee_id, start, end)]


@router.post("/days/{day_id}/edit", auth=perm("attendance.day.manage"), response=DayOut)
def edit_day(request, day_id: UUID, data: DayEditIn):
    return DayOut.of(commands.edit_day(day_id, data, request.auth.id))


@router.post("/record", auth=perm("attendance.day.manage"), response=DayOut)
def record_attendance(request, data: ManualAttendanceIn):
    day = commands.record_attendance(
        employee_id=data.employee_id, work_date=data.work_date, first_in=data.first_in,
        last_out=data.last_out, actor_id=request.auth.id)
    return DayOut.of(day)


# --- overtime ----------------------------------------------------------------


@router.get("/overtime", auth=perm("attendance.overtime.read"), response=list[OvertimeDayOut])
def list_overtime(request, status: str | None = Query(None), employee_id: UUID | None = Query(None),
                  start: date | None = Query(None), end: date | None = Query(None)):
    return [OvertimeDayOut.of(d) for d in queries.overtime_days(status, employee_id, start, end)]


@router.post("/overtime/approve", auth=perm("attendance.overtime.read"), response=list[OvertimeDayOut])
def approve_overtime(request, data: OvertimeDecisionIn):
    perms = iam_cache.cached_permissions_for(request.auth.id)
    acted = commands.approve_overtime(data.day_ids, actor_id=request.auth.id, actor_perms=perms)
    return [OvertimeDayOut.of(d) for d in acted]


@router.post("/overtime/reject", auth=perm("attendance.overtime.read"), response=list[OvertimeDayOut])
def reject_overtime(request, data: OvertimeDecisionIn):
    perms = iam_cache.cached_permissions_for(request.auth.id)
    acted = commands.reject_overtime(data.day_ids, actor_id=request.auth.id, actor_perms=perms)
    return [OvertimeDayOut.of(d) for d in acted]


@router.get("/overtime/eligibility/department", auth=perm("attendance.overtime.manage"), response=dict)
def get_department_overtime(request, org_unit_id: UUID = Query(...)):
    policy = queries.department_overtime(org_unit_id)
    return {"eligible": policy.eligible if policy is not None else None}


@router.put("/overtime/eligibility/department", auth=perm("attendance.overtime.manage"), response=dict)
def set_department_overtime(request, data: DepartmentOvertimeIn):
    policy = commands.set_department_overtime(data.org_unit_id, data.eligible)
    return {"eligible": policy.eligible}


@router.get("/overtime/eligibility/employee", auth=perm("attendance.overtime.manage"), response=dict)
def get_employee_overtime(request, employee_id: UUID = Query(...)):
    policy = queries.employee_overtime(employee_id)
    return {"eligible": policy.eligible if policy is not None else None}


@router.put("/overtime/eligibility/employee", auth=perm("attendance.overtime.manage"), response=dict)
def set_employee_overtime(request, data: EmployeeOvertimeIn):
    policy = commands.set_employee_overtime(data.employee_id, data.eligible)
    return {"eligible": policy.eligible}


# --- regularizations ---------------------------------------------------------


@router.get("/regularizations", auth=perm("attendance.regularization.approve"), response=list[RegularizationOut])
def list_regularizations(request, status: str | None = Query(None)):
    return [RegularizationOut.of(r) for r in queries.all_regularizations(status)]


@router.post("/regularizations", auth=perm("attendance.regularization.request"), response={201: RegularizationOut})
def request_regularization(request, data: RegularizationIn):
    reg = commands.request_regularization(
        employee_id=data.employee_id, work_date=data.work_date, requested_in=data.requested_in,
        requested_out=data.requested_out, reason=data.reason, actor_id=request.auth.id)
    return Status(201, RegularizationOut.of(reg))


@router.post("/regularizations/{reg_id}/decide", auth=perm("attendance.regularization.approve"), response=dict)
def decide_regularization(request, reg_id: UUID, decision: str = Query(...)):
    approval = ApprovalRequest.objects.filter(entity_id=reg_id, status="pending").first()
    if approval is None:
        raise HttpError(404, "no pending approval for this regularization")
    task = approval.tasks.filter(status="pending", assignee_id=request.auth.id).first()
    if task is None:
        raise HttpError(403, "no pending task assigned to you for this regularization")
    workflow.act(task.id, request.auth.id, decision)
    return {"ok": True}

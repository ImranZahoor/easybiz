from __future__ import annotations

from datetime import date, datetime, time
from uuid import UUID

from ninja import Schema

from easybiz.modules.attendance.enums import PunchDirection


class PunchIn(Schema):
    employee_ref: str
    punched_at: datetime
    direction: str = PunchDirection.UNKNOWN.value
    source_key: str
    raw: dict = {}


class DeviceIn(Schema):
    code: str
    name: str
    kind: str = "api"
    location: str = ""


class DeviceOut(Schema):
    id: str
    code: str
    name: str
    kind: str
    location: str
    active: bool
    has_key: bool

    @classmethod
    def of(cls, d) -> DeviceOut:
        return cls(id=str(d.id), code=d.code, name=d.name, kind=d.kind, location=d.location,
                   active=d.active, has_key=d.api_key_id is not None)


class IssuedKeyOut(Schema):
    secret: str  # shown once


class BadgeIn(Schema):
    employee_id: UUID
    badge: str
    device_id: UUID | None = None


class BadgeOut(Schema):
    id: str
    employee_id: str
    badge: str
    device_id: str | None
    active: bool

    @classmethod
    def of(cls, b) -> BadgeOut:
        return cls(id=str(b.id), employee_id=str(b.employee_id), badge=b.badge,
                   device_id=str(b.device_id) if b.device_id else None, active=b.active)


class PunchOut(Schema):
    id: str
    device_id: str
    employee_ref: str
    employee_id: str | None
    punched_at: str
    direction: str

    @classmethod
    def of(cls, p) -> PunchOut:
        return cls(id=str(p.id), device_id=str(p.device_id), employee_ref=p.employee_ref,
                   employee_id=str(p.employee_id) if p.employee_id else None,
                   punched_at=p.punched_at.isoformat(), direction=p.direction)


class ShiftIn(Schema):
    code: str
    name: str
    start_time: time
    end_time: time
    crosses_midnight: bool = False
    break_minutes: int = 0
    grace_in_minutes: int = 0
    grace_out_minutes: int = 0
    expected_minutes: int = 0
    min_overtime_minutes: int = 0


class ShiftOut(Schema):
    id: str
    code: str
    name: str
    start_time: str
    end_time: str
    crosses_midnight: bool
    expected_minutes: int

    @classmethod
    def of(cls, s) -> ShiftOut:
        return cls(id=str(s.id), code=s.code, name=s.name, start_time=s.start_time.isoformat(),
                   end_time=s.end_time.isoformat(), crosses_midnight=s.crosses_midnight,
                   expected_minutes=s.expected_minutes)


class RosterIn(Schema):
    employee_id: UUID
    work_date: date
    shift_id: UUID


class EmployeeShiftIn(Schema):
    employee_id: UUID
    shift_id: UUID
    effective_from: date
    effective_to: date | None = None


class DayOut(Schema):
    id: str
    employee_id: str
    work_date: str
    first_in: str | None
    last_out: str | None
    worked_minutes: int
    status: str
    late_minutes: int
    early_leave_minutes: int
    short_minutes: int
    overtime_minutes: int
    source: str
    finalized: bool

    @classmethod
    def of(cls, d) -> DayOut:
        return cls(id=str(d.id), employee_id=str(d.employee_id), work_date=d.work_date.isoformat(),
                   first_in=d.first_in.isoformat() if d.first_in else None,
                   last_out=d.last_out.isoformat() if d.last_out else None,
                   worked_minutes=d.worked_minutes, status=d.status, late_minutes=d.late_minutes,
                   early_leave_minutes=d.early_leave_minutes, short_minutes=d.short_minutes,
                   overtime_minutes=d.overtime_minutes, source=d.source, finalized=d.finalized)


class EmployeeShiftOut(Schema):
    id: str
    employee_id: str
    shift_id: str
    shift_code: str | None
    shift_name: str | None
    effective_from: str
    effective_to: str | None

    @classmethod
    def of(cls, item) -> EmployeeShiftOut:
        row, shift = item["row"], item["shift"]
        return cls(id=str(row.id), employee_id=str(row.employee_id), shift_id=str(row.shift_id),
                   shift_code=shift.code if shift else None, shift_name=shift.name if shift else None,
                   effective_from=row.effective_from.isoformat(),
                   effective_to=row.effective_to.isoformat() if row.effective_to else None)


class OvertimeDayOut(Schema):
    id: str
    employee_id: str
    work_date: str
    overtime_minutes: int
    overtime_status: str
    approved_overtime_minutes: int
    approved_by: str | None

    @classmethod
    def of(cls, d) -> OvertimeDayOut:
        return cls(id=str(d.id), employee_id=str(d.employee_id), work_date=d.work_date.isoformat(),
                   overtime_minutes=d.overtime_minutes, overtime_status=d.overtime_status,
                   approved_overtime_minutes=d.approved_overtime_minutes,
                   approved_by=str(d.approved_by) if d.approved_by else None)


class OvertimeDecisionIn(Schema):
    day_ids: list[UUID]


class OvertimePolicyRow(Schema):
    key: str  # org_unit_id / grade / employee_id depending on the level
    eligible: bool


class EligibilityOverviewOut(Schema):
    departments: list[OvertimePolicyRow]
    grades: list[OvertimePolicyRow]
    employees: list[OvertimePolicyRow]
    grades_in_use: list[str]


class SetOvertimePolicyIn(Schema):
    level: str  # department | grade | employee
    key: str
    eligible: bool | None = None  # None clears the policy (inherit)


class DayEditIn(Schema):
    first_in: datetime | None = None
    last_out: datetime | None = None
    worked_minutes: int


class ManualAttendanceIn(Schema):
    employee_id: UUID
    work_date: date
    first_in: datetime | None = None
    last_out: datetime | None = None


class RegularizationIn(Schema):
    employee_id: UUID
    work_date: date
    requested_in: datetime | None = None
    requested_out: datetime | None = None
    reason: str = ""


class RegularizationOut(Schema):
    id: str
    employee_id: str
    work_date: str
    reason: str
    status: str

    @classmethod
    def of(cls, r) -> RegularizationOut:
        return cls(id=str(r.id), employee_id=str(r.employee_id), work_date=r.work_date.isoformat(),
                   reason=r.reason, status=r.status)

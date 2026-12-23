from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID

from django.utils import timezone as dj_timezone

from easybiz.core.contracts import CalendarProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.attendance import queries
from easybiz.modules.attendance.enums import DayStatus, PunchDirection
from easybiz.modules.attendance.models import AttendanceDay, Punch

# v1 simplification: shift wall-clock times are interpreted in the punches' timezone (UTC here);
# per-tenant/device local-tz normalization is a later refinement.


def combine(d: date, t: time) -> datetime:
    return datetime.combine(d, t, tzinfo=timezone.utc)


def minutes_between(later: datetime, earlier: datetime) -> int:
    return max(int((later - earlier).total_seconds() // 60), 0)


def day_window(work_date: date, shift) -> tuple[datetime, datetime]:
    if shift is not None and shift.crosses_midnight:
        return combine(work_date, shift.start_time), combine(work_date + timedelta(days=1), shift.end_time)
    return combine(work_date, time(0, 0)), combine(work_date, time(23, 59, 59, 999999))


def pair_punches(punches) -> tuple[datetime | None, datetime | None, int, bool]:
    """Greedy in→out pairing. Returns (first_in, last_out, worked_minutes, unpaired). An 'unknown'
    punch alternates (in when none is open, else out); double-in / out-without-in flag unpaired."""
    open_in = None
    first_in = last_out = None
    worked = 0
    unpaired = False
    for p in punches:
        direction = p.direction
        if direction == PunchDirection.UNKNOWN.value:
            direction = PunchDirection.IN.value if open_in is None else PunchDirection.OUT.value
        if direction == PunchDirection.IN.value:
            if open_in is None:
                open_in = p.punched_at
                if first_in is None:
                    first_in = p.punched_at
            else:
                unpaired = True  # double-in; the earlier open stands
        else:
            if open_in is not None:
                worked += int((p.punched_at - open_in).total_seconds() // 60)
                last_out = p.punched_at
                open_in = None
            else:
                unpaired = True  # out with no open in
    if open_in is not None:
        unpaired = True  # missing out
    return first_in, last_out, worked, unpaired


def classify(employee_id: UUID, work_date: date, worked_minutes: int, has_punches: bool, unpaired: bool) -> str:
    if worked_minutes > 0:
        return DayStatus.PARTIAL.value if unpaired else DayStatus.PRESENT.value
    if has_punches:
        return DayStatus.PARTIAL.value  # punched but no complete in→out interval
    calendar = capabilities.get(CalendarProvider, optional=True)
    if calendar is not None:
        if calendar.is_holiday(work_date):
            return DayStatus.HOLIDAY.value
        if calendar.approved_leave_on(employee_id, work_date):
            return DayStatus.LEAVE.value
        if calendar.is_weekend(work_date):
            return DayStatus.WEEKEND.value
    return DayStatus.ABSENT.value


def resolve_day(employee_id: UUID, work_date: date) -> AttendanceDay:
    """Derive one AttendanceDay from the employee's punches, shift, and calendar. Idempotent; never
    overwrites a finalized (manually-corrected / regularized) day."""
    existing = AttendanceDay.objects.filter(employee_id=employee_id, work_date=work_date).first()
    if existing is not None and existing.finalized:
        return existing

    shift = queries.shift_for(employee_id, work_date)
    window_start, window_end = day_window(work_date, shift)
    punches = list(
        Punch.objects.filter(employee_id=employee_id, punched_at__gte=window_start, punched_at__lte=window_end)
        .order_by("punched_at")
    )
    first_in, last_out, worked, unpaired = pair_punches(punches)
    worked_minutes = max(worked - (shift.break_minutes if shift else 0), 0) if worked else 0
    status = classify(employee_id, work_date, worked_minutes, bool(punches), unpaired)

    late = early = short = overtime = 0
    if shift is not None and worked_minutes > 0:
        start_dt = combine(work_date, shift.start_time)
        end_date = work_date + timedelta(days=1) if shift.crosses_midnight else work_date
        end_dt = combine(end_date, shift.end_time)
        if first_in is not None:
            late = minutes_between(first_in, start_dt + timedelta(minutes=shift.grace_in_minutes))
        if last_out is not None:
            early = minutes_between(end_dt - timedelta(minutes=shift.grace_out_minutes), last_out)
        short = max(shift.expected_minutes - worked_minutes, 0)
        overtime = max(worked_minutes - shift.expected_minutes - shift.min_overtime_minutes, 0)

    day, _ = AttendanceDay.objects.update_or_create(
        employee_id=employee_id, work_date=work_date,
        defaults=dict(
            first_in=first_in, last_out=last_out, worked_minutes=worked_minutes,
            shift_id=shift.id if shift else None, status=status, late_minutes=late,
            early_leave_minutes=early, short_minutes=short, overtime_minutes=overtime,
            resolved_at=dj_timezone.now(),
        ),
    )
    return day

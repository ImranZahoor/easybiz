from datetime import date, timedelta

from easybiz.core.events import service as events
from easybiz.core.kernel.registry import subscribe
from easybiz.core.workflow import service as workflow
from easybiz.modules.attendance.enums import DaySource, DayStatus, RegularizationStatus
from easybiz.modules.attendance.models import AttendanceDay, EmployeeBadge, RegularizationRequest
from easybiz.modules.attendance.resolver import minutes_between, resolve_day


@subscribe("hr.leave.approved")
def reresolve_on_leave_approved(event):
    """Re-resolve the covered days so an approved-after-the-fact leave flips ABSENT → LEAVE (and is
    no longer counted as an unpaid absence, which would otherwise double-dock against payroll LOP)."""
    _reresolve_leave_range(event["payload"])


@subscribe("hr.leave.cancelled")
def reresolve_on_leave_cancelled(event):
    """Re-resolve the covered days so a cancelled leave flips LEAVE back to its real status."""
    _reresolve_leave_range(event["payload"])


def _reresolve_leave_range(payload):
    employee_id = payload.get("employee_id")
    if not employee_id:
        return
    day = date.fromisoformat(payload["start_date"])
    end = date.fromisoformat(payload["end_date"])
    while day <= end:
        resolve_day(employee_id, day)
        day += timedelta(days=1)


@subscribe("hr.employee.terminated")
def deactivate_badges_on_termination(event):
    """Stop ingesting for a terminated employee by deactivating their badges."""
    employee_id = event["payload"].get("employee_id")
    if employee_id:
        EmployeeBadge.objects.filter(employee_id=employee_id).update(active=False)


@subscribe("core.membership.removed")
def on_membership_removed(event):
    """No attendance state is keyed by membership; nothing to clean up (hook kept for parity)."""


def _apply(request, status, decided_event):
    reg = RegularizationRequest.objects.get(id=request.entity_id)
    if status == RegularizationStatus.APPROVED.value:
        worked = minutes_between(reg.requested_out, reg.requested_in) if (reg.requested_in and reg.requested_out) else 0
        AttendanceDay.objects.update_or_create(
            employee_id=reg.employee_id, work_date=reg.work_date,
            defaults=dict(first_in=reg.requested_in, last_out=reg.requested_out, worked_minutes=worked,
                          status=DayStatus.PRESENT.value, source=DaySource.REGULARIZED.value, finalized=True),
        )
        events.publish(
            "attendance.day.finalized",
            {"employee_id": str(reg.employee_id), "work_date": reg.work_date.isoformat(),
             "status": DayStatus.PRESENT.value, "worked_minutes": worked},
            producer="attendance",
        )
    reg.status = status
    reg.save(update_fields=["status"])
    events.publish(decided_event, {"regularization_id": str(reg.id), "status": status}, producer="attendance")


class AttendanceRegularizationHandler:
    """Applies a workflow decision to the attendance day being regularized."""

    def on_approved(self, request):
        _apply(request, RegularizationStatus.APPROVED.value, "attendance.regularization.decided")

    def on_rejected(self, request):
        _apply(request, RegularizationStatus.REJECTED.value, "attendance.regularization.decided")


workflow.register_handler(
    "attendance.regularization",
    AttendanceRegularizationHandler(),
    context_keys=["work_date", "employee_id"],
)

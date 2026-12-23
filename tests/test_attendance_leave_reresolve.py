from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import handlers, queries
from easybiz.modules.attendance.enums import DayStatus
from easybiz.modules.attendance.models import AttendanceDay
from easybiz.modules.hr.enums import LeaveStatus
from easybiz.modules.hr.models import Calendar, Employee, LeaveRequest, LeaveType

DAY = date(2026, 11, 2)  # a Monday


def test_leave_approved_reclassifies_absent_day(synced, provision):
    tenant = provision(slug="lr1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        Calendar.objects.update(is_default=False)
        Calendar.objects.create(code="std", name="Std", is_default=True, weekend_days=[5, 6])
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        # a day resolved as ABSENT before any leave existed
        AttendanceDay.objects.create(employee_id=emp.id, work_date=DAY, status=DayStatus.ABSENT.value)
        assert queries.unpaid_absence_days(emp.id, DAY, DAY) == Decimal(1)

        # leave approved after the fact, covering that day
        lt = LeaveType.objects.create(code="zlwp", name="LWP", paid=False)
        LeaveRequest.objects.create(employee=emp, leave_type=lt, start_date=DAY, end_date=DAY,
                                    working_days=Decimal("1"), status=LeaveStatus.APPROVED.value)
        handlers.reresolve_on_leave_approved(
            {"payload": {"employee_id": str(emp.id), "start_date": DAY.isoformat(), "end_date": DAY.isoformat()}})

        day = AttendanceDay.objects.get(employee_id=emp.id, work_date=DAY)
        assert day.status == DayStatus.LEAVE
        assert queries.unpaid_absence_days(emp.id, DAY, DAY) == Decimal(0)  # no longer an unpaid absence

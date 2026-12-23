from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import CalendarProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.hr.enums import LeaveStatus
from easybiz.modules.hr.models import Calendar, Employee, Holiday, LeaveRequest, LeaveType


def test_calendar_provider_classifies_a_date(synced, provision):
    tenant = provision(slug="cal1", modules=("hr",))
    with tenant_context(tenant):
        Calendar.objects.update(is_default=False)  # HR seeds a default; isolate ours
        cal = Calendar.objects.create(code="std", name="Std", is_default=True, weekend_days=[5, 6])  # Sat/Sun
        Holiday.objects.create(calendar=cal, date=date(2026, 11, 26))
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        lt = LeaveType.objects.create(code="zcal_leave", name="Cal Leave", paid=True)
        LeaveRequest.objects.create(employee=emp, leave_type=lt, start_date=date(2026, 11, 10),
                                    end_date=date(2026, 11, 11), working_days=Decimal("2"),
                                    status=LeaveStatus.APPROVED.value)
        cp = capabilities.get(CalendarProvider)
        assert cp.is_weekend(date(2026, 11, 28)) is True   # Saturday
        assert cp.is_weekend(date(2026, 11, 30)) is False  # Monday
        assert cp.is_holiday(date(2026, 11, 26)) is True
        assert cp.is_holiday(date(2026, 11, 27)) is False
        assert cp.approved_leave_on(emp.id, date(2026, 11, 10)) == "zcal_leave"
        assert cp.approved_leave_on(emp.id, date(2026, 11, 12)) is None

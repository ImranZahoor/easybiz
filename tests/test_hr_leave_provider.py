import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import LeaveProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.hr import queries
from easybiz.modules.hr.models import Calendar, Employee, LeaveRequest, LeaveType

NOV = (date(2026, 11, 1), date(2026, 11, 30))


def _cal(weekend_days):
    Calendar.objects.update(is_default=False)  # HR seeds a default calendar; make ours the only one
    return Calendar.objects.create(code="testcal", name="Test", is_default=True, weekend_days=weekend_days)


def _emp():
    return Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))


def _leave(emp, lt, start, end, start_half=False, end_half=False):
    return LeaveRequest.objects.create(
        employee=emp, leave_type=lt, start_date=start, end_date=end, start_half=start_half,
        end_half=end_half, working_days=Decimal("1"), status="approved",
    )


def test_unpaid_leave_days_counts_approved_unpaid_only(synced, provision):
    tenant = provision(slug="lp1", modules=("hr",))
    with tenant_context(tenant):
        _cal([])  # no weekends → working days == calendar days (predictable)
        emp = _emp()
        unpaid = LeaveType.objects.create(code="zlop", name="Unpaid", paid=False)
        paid = LeaveType.objects.create(code="zpaid", name="Annual", paid=True)
        _leave(emp, unpaid, date(2026, 11, 10), date(2026, 11, 12))  # 3 days
        _leave(emp, paid, date(2026, 11, 20), date(2026, 11, 22))  # paid → ignored
        assert queries.unpaid_leave_days(emp.id, *NOV) == Decimal("3")


def test_unpaid_leave_clipped_to_period_and_half_day(synced, provision):
    tenant = provision(slug="lp2", modules=("hr",))
    with tenant_context(tenant):
        _cal([])
        emp = _emp()
        unpaid = LeaveType.objects.create(code="zlop", name="Unpaid", paid=False)
        _leave(emp, unpaid, date(2026, 11, 28), date(2026, 12, 5))  # straddles end → clip to 28..30 = 3
        emp2 = Employee.objects.create(employee_no="E2", first_name="H", last_name="X", hire_date=date(2020, 1, 1))
        _leave(emp2, unpaid, date(2026, 11, 10), date(2026, 11, 10), start_half=True)  # half day
        assert queries.unpaid_leave_days(emp.id, *NOV) == Decimal("3")
        assert queries.unpaid_leave_days(emp2.id, *NOV) == Decimal("0.5")


def test_working_days_in_excludes_weekends(synced, provision):
    tenant = provision(slug="lp3", modules=("hr",))
    with tenant_context(tenant):
        _cal([5, 6])  # Sat/Sun off
        # Nov 2026 has 30 days; count weekdays Mon–Fri.
        expected = sum(1 for d in range(1, 31) if date(2026, 11, d).weekday() not in (5, 6))
        assert queries.working_days_in(*NOV) == Decimal(expected)


def test_provider_registered(synced, provision):
    tenant = provision(slug="lp4", modules=("hr",))
    with tenant_context(tenant):
        _cal([])
        emp = _emp()
        provider = capabilities.get(LeaveProvider)
        assert provider is not None
        assert provider.working_days(*NOV) == Decimal("30")
        assert provider.unpaid_leave_days(emp.id, *NOV) == Decimal("0")

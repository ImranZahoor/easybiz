from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import LeaveBalance
from tests.test_hr_leave_requests_api import _mk_default_calendar, _mk_leave_type
from tests.test_hr_positions_api import _post, _setup


def _annual_type(owner, slug, allowance="5", rate="20", code="ANNUAL"):
    return _mk_leave_type(
        owner, slug, code=code, name=code.title(), paid=True,
        accrual_rate=rate, accrual_period="annual", probation_allowance=allowance, allow_negative=True,
    )


def _emp(owner, slug, no, probation_end):
    return _post(
        "/api/hr/employees", owner,
        {"employee_no": no, "first_name": "A", "last_name": "B", "hire_date": "2026-01-01", "probation_end": probation_end},
        slug=slug,
    ).json()["id"]


def _balance(tenant, eid, lt_id):
    with tenant_context(tenant):
        b = LeaveBalance.objects.filter(employee_id=eid, leave_type_id=lt_id).first()
        return b.balance if b else None


def test_hire_on_probation_grants_allowance(synced, provision):
    tenant, owner = _setup(provision, "hrpl1")
    _mk_default_calendar(owner, "hrpl1")
    lt = _annual_type(owner, "hrpl1")
    eid = _emp(owner, "hrpl1", "E-ON", "2099-01-01")
    assert _balance(tenant, eid, lt["id"]) == Decimal("5")


def test_hire_without_probation_grants_full_annual(synced, provision):
    tenant, owner = _setup(provision, "hrpl2")
    _mk_default_calendar(owner, "hrpl2")
    lt = _annual_type(owner, "hrpl2")
    eid = _emp(owner, "hrpl2", "E-OFF", "2000-01-01")
    assert _balance(tenant, eid, lt["id"]) == Decimal("20")


def test_hire_zero_allowance_grants_nothing_on_probation(synced, provision):
    tenant, owner = _setup(provision, "hrpl3")
    _mk_default_calendar(owner, "hrpl3")
    lt = _annual_type(owner, "hrpl3", allowance="0", rate="10", code="SICK")
    eid = _emp(owner, "hrpl3", "E-ZERO", "2099-01-01")
    assert _balance(tenant, eid, lt["id"]) in (None, Decimal("0"))

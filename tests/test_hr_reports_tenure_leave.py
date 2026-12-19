from datetime import date, timedelta
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import LeaveBalance
from tests.test_hr_leave_requests_api import _wf_act
from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _hire(owner, slug, employee_no, hire_date):
    r = _post(
        "/api/hr/employees",
        owner,
        {
            "employee_no": employee_no,
            "first_name": employee_no,
            "last_name": "Test",
            "hire_date": hire_date,
        },
        slug=slug,
    )
    assert r.status_code == 201, r.content
    return r.json()


def _terminate(owner, slug, employee_id, effective_date):
    r = _post(
        f"/api/hr/employees/{employee_id}/terminate",
        owner,
        {"effective_date": effective_date},
        slug=slug,
    )
    assert r.status_code == 200, r.content
    return r.json()


def _mk_default_calendar(owner, slug):
    _post(
        "/api/hr/calendars",
        owner,
        {"code": "MAIN", "name": "Main", "is_default": True, "weekend_days": [5, 6]},
        slug=slug,
    )


def _mk_leave_type(owner, slug, **over):
    body = {"code": "ANNUAL", "name": "Annual", "requires_approval": True, "allow_negative": True}
    body.update(over)
    return _post("/api/hr/leave-types", owner, body, slug=slug).json()


def test_tenure_buckets_sum_and_average_and_excludes_terminated(synced, provision):
    _, owner = _setup(provision, "hrten1")
    slug = "hrten1"
    today = date.today()
    tenures = [100, 500, 1300, 2000]
    for i, days in enumerate(tenures):
        _hire(owner, slug, f"E{i}", (today - timedelta(days=days)).isoformat())
    terminated = _hire(owner, slug, "T0", (today - timedelta(days=50)).isoformat())
    _terminate(owner, slug, terminated["id"], today.isoformat())

    r = _get("/api/hr/reports/tenure", owner, slug=slug)
    assert r.status_code == 200
    body = r.json()
    assert body["employee_count"] == 4
    buckets = body["buckets"]
    assert sum(buckets.values()) == 4
    assert buckets == {"<1y": 1, "1-3y": 1, "3-5y": 1, "5y+": 1}
    expected_average = round(sum(tenures) / len(tenures))
    assert abs(body["average_days"] - expected_average) <= 1


def test_leave_utilization_balance_and_approved_days_year_scoped(synced, provision):
    tenant, owner = _setup(provision, "hrten2")
    slug = "hrten2"
    _mk_default_calendar(owner, slug)
    lt = _mk_leave_type(owner, slug)
    employee = _hire(owner, slug, "E0", "2026-01-01")
    eid = employee["id"]
    with tenant_context(tenant):
        LeaveBalance.objects.create(
            employee_id=eid, leave_type_id=lt["id"], year=2026, balance=Decimal("5")
        )
    _, approver = _add_user(tenant, "appr@hrten2.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        {
            "leave_type_code": lt["code"],
            "start_date": "2026-03-02",
            "end_date": "2026-03-03",
            "employee_id": eid,
        },
        slug=slug,
    ).json()["id"]
    r = _wf_act(rid, approver, slug, "approve")
    assert r.status_code == 200
    assert r.json()["status"] == "approved"

    r = _get("/api/hr/reports/leave-utilization?year=2026", owner, slug=slug)
    assert r.status_code == 200
    rows = r.json()
    # Hiring auto-grants entitlement for every active paid leave type (including the seeded ones),
    # so the report lists more than this test's type; assert this type's computed row specifically.
    assert {
        "leave_type_code": lt["code"],
        "total_balance": "3.00",
        "approved_days": "2.00",
    } in rows

    r = _get("/api/hr/reports/leave-utilization?year=2025", owner, slug=slug)
    assert r.status_code == 200
    assert r.json() == []


def test_reports_require_hr_report_read_403(synced, provision):
    tenant, owner = _setup(provision, "hrten3")
    slug = "hrten3"
    _, tok = _add_user(tenant, "u@hrten3.test", ["hr_employee"])
    r1 = _get("/api/hr/reports/tenure", tok, slug=slug)
    assert r1.status_code == 403
    r2 = _get("/api/hr/reports/leave-utilization?year=2026", tok, slug=slug)
    assert r2.status_code == 403


def test_empty_tenant_tenure_and_leave_utilization(synced, provision):
    _, owner = _setup(provision, "hrten4")
    slug = "hrten4"
    r1 = _get("/api/hr/reports/tenure", owner, slug=slug)
    assert r1.status_code == 200
    assert r1.json() == {
        "employee_count": 0,
        "average_days": 0,
        "buckets": {"<1y": 0, "1-3y": 0, "3-5y": 0, "5y+": 0},
    }
    r2 = _get("/api/hr/reports/leave-utilization", owner, slug=slug)
    assert r2.status_code == 200
    assert r2.json() == []

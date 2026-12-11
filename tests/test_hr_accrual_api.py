from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import AccrualGrant, LeaveBalance
from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _leave_type_body(**over):
    body = {
        "code": "ANNUAL",
        "name": "Annual",
        "accrual_rate": "1.50",
        "max_balance": "3.00",
    }
    body.update(over)
    return body


def _mk_leave_type(owner, slug, **over):
    return _post("/api/hr/leave-types", owner, _leave_type_body(**over), slug=slug).json()


def _employee_body(**over):
    body = {
        "employee_no": "E-100",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-01",
    }
    body.update(over)
    return body


def _mk_employee(owner, slug, **over):
    return _post("/api/hr/employees", owner, _employee_body(**over), slug=slug).json()["id"]


def _run_accrual(owner, slug, leave_type_id, period_key, as_of):
    return _post(
        "/api/hr/leave/accrual",
        owner,
        {"leave_type_id": leave_type_id, "period_key": period_key, "as_of": as_of},
        slug=slug,
    )


def _balances_by_employee(tenant, leave_type_id, year, employee_ids):
    with tenant_context(tenant):
        return {
            eid: str(
                LeaveBalance.objects.get(
                    employee_id=eid, leave_type_id=leave_type_id, year=year
                ).balance
            )
            for eid in employee_ids
        }


def test_accrual_run_grants_and_is_idempotent_then_caps(synced, provision):
    tenant, owner = _setup(provision, "hracc1")
    lt = _mk_leave_type(owner, "hracc1")
    e1 = _mk_employee(owner, "hracc1", employee_no="E-1a")
    e2 = _mk_employee(owner, "hracc1", employee_no="E-1b")

    r = _run_accrual(owner, "hracc1", lt["id"], "2026-01", "2026-01-31")
    assert r.status_code == 200
    assert r.json()["granted"] == 2
    bals = _balances_by_employee(tenant, lt["id"], 2026, [e1, e2])
    assert bals[e1] == "1.50" and bals[e2] == "1.50"

    r = _run_accrual(owner, "hracc1", lt["id"], "2026-01", "2026-01-31")
    assert r.status_code == 200
    assert r.json()["granted"] == 0
    bals = _balances_by_employee(tenant, lt["id"], 2026, [e1, e2])
    assert bals[e1] == "1.50" and bals[e2] == "1.50"

    r = _run_accrual(owner, "hracc1", lt["id"], "2026-02", "2026-02-28")
    assert r.status_code == 200
    assert r.json()["granted"] == 2
    bals = _balances_by_employee(tenant, lt["id"], 2026, [e1, e2])
    assert bals[e1] == "3.00" and bals[e2] == "3.00"

    r = _run_accrual(owner, "hracc1", lt["id"], "2026-03", "2026-03-31")
    assert r.status_code == 200
    assert r.json()["granted"] == 2
    bals = _balances_by_employee(tenant, lt["id"], 2026, [e1, e2])
    assert bals[e1] == "3.00" and bals[e2] == "3.00"
    with tenant_context(tenant):
        balance = LeaveBalance.objects.get(employee_id=e1, leave_type_id=lt["id"], year=2026)
        grant = AccrualGrant.objects.get(balance=balance, period_key="2026-03")
        assert grant.amount == Decimal("0.00")


def test_accrual_run_requires_settings_manage_403(synced, provision):
    tenant, owner = _setup(provision, "hracc2")
    lt = _mk_leave_type(owner, "hracc2")
    _mk_employee(owner, "hracc2")
    _, tok = _add_user(tenant, "u@hracc2.test", ["hr_manager"])
    r = _run_accrual(tok, "hracc2", lt["id"], "2026-01", "2026-01-31")
    assert r.status_code == 403


def test_list_accrual_runs_newest_first_requires_settings_manage(synced, provision):
    tenant, owner = _setup(provision, "hracc6")
    lt = _mk_leave_type(owner, "hracc6")
    _mk_employee(owner, "hracc6")
    _run_accrual(owner, "hracc6", lt["id"], "2026-01", "2026-01-31")
    _run_accrual(owner, "hracc6", lt["id"], "2026-02", "2026-02-28")

    r = _get("/api/hr/leave/accrual-runs", owner, slug="hracc6")
    assert r.status_code == 200
    rows = r.json()
    assert len(rows) == 2
    assert [row["period_key"] for row in rows] == ["2026-02", "2026-01"]
    assert [row["granted"] for row in rows] == [1, 1]
    assert all(row["leave_type_code"] == "ANNUAL" for row in rows)

    _, tok = _add_user(tenant, "u@hracc6.test", ["hr_manager"])
    r = _get("/api/hr/leave/accrual-runs", tok, slug="hracc6")
    assert r.status_code == 403


def test_get_balances_read_all_sees_all_and_filters(synced, provision):
    tenant, owner = _setup(provision, "hracc3")
    lt = _mk_leave_type(owner, "hracc3")
    e1 = _mk_employee(owner, "hracc3", employee_no="E-3a")
    e2 = _mk_employee(owner, "hracc3", employee_no="E-3b")
    _run_accrual(owner, "hracc3", lt["id"], "2026-01", "2026-01-31")

    r = _get("/api/hr/leave/balances", owner, slug="hracc3")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert {e1, e2} <= employee_ids

    r = _get(f"/api/hr/leave/balances?employee_id={e1}", owner, slug="hracc3")
    assert r.status_code == 200
    rows = r.json()
    assert {row["employee_id"] for row in rows} == {e1}


def test_get_balances_own_only_for_request_only_caller(synced, provision):
    tenant, owner = _setup(provision, "hracc4")
    lt = _mk_leave_type(owner, "hracc4")
    requester_user, requester_tok = _add_user(tenant, "req@hracc4.test", ["hr_employee"])
    own_eid = _mk_employee(
        owner, "hracc4", employee_no="E-4a", user_id=str(requester_user.id)
    )
    other_eid = _mk_employee(owner, "hracc4", employee_no="E-4b")
    _run_accrual(owner, "hracc4", lt["id"], "2026-01", "2026-01-31")

    r = _get(f"/api/hr/leave/balances?employee_id={other_eid}", requester_tok, slug="hracc4")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert employee_ids == {own_eid}


def test_get_balances_manager_without_request_perm_sees_all(synced, provision):
    tenant, owner = _setup(provision, "hracc5")
    lt = _mk_leave_type(owner, "hracc5")
    e1 = _mk_employee(owner, "hracc5", employee_no="E-5a")
    e2 = _mk_employee(owner, "hracc5", employee_no="E-5b")
    _run_accrual(owner, "hracc5", lt["id"], "2026-01", "2026-01-31")
    _, manager = _add_user(tenant, "mgr@hracc5.test", ["hr_manager"])

    r = _get("/api/hr/leave/balances", manager, slug="hracc5")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert {e1, e2} <= employee_ids

from django_tenants.utils import tenant_context

from easybiz.core.org import service as org
from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _unit(tenant, name):
    with tenant_context(tenant):
        return org.create_unit(name)


def _hire(owner, slug, employee_no, hire_date, org_unit_id=None, position_id=None):
    body = {
        "employee_no": employee_no,
        "first_name": employee_no,
        "last_name": "Test",
        "hire_date": hire_date,
    }
    if org_unit_id is not None:
        body["org_unit_id"] = str(org_unit_id)
    if position_id is not None:
        body["position_id"] = str(position_id)
    r = _post("/api/hr/employees", owner, body, slug=slug)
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


def test_headcount_by_status_sums_to_total(synced, provision):
    tenant, owner = _setup(provision, "hrrep1")
    slug = "hrrep1"
    _hire(owner, slug, "A", "2026-01-01")
    b = _hire(owner, slug, "B", "2026-01-01")
    _terminate(owner, slug, b["id"], "2026-02-01")
    _hire(owner, slug, "C", "2026-01-01")

    r = _get("/api/hr/reports/headcount?group_by=status", owner, slug=slug)
    assert r.status_code == 200
    rows = r.json()
    total = sum(row["count"] for row in rows)
    assert total == 3
    by_key = {row["key"]: row["count"] for row in rows}
    assert by_key.get("active") == 2
    assert by_key.get("terminated") == 1


def test_headcount_by_org_unit(synced, provision):
    tenant, owner = _setup(provision, "hrrep2")
    slug = "hrrep2"
    org1 = _unit(tenant, "Engineering")
    org2 = _unit(tenant, "Sales")
    _hire(owner, slug, "A", "2026-01-01", org_unit_id=org1.id)
    _hire(owner, slug, "B", "2026-01-01", org_unit_id=org1.id)
    _hire(owner, slug, "C", "2026-01-01", org_unit_id=org2.id)

    r = _get("/api/hr/reports/headcount?group_by=org_unit", owner, slug=slug)
    assert r.status_code == 200
    rows = r.json()
    by_key = {row["key"]: row["count"] for row in rows}
    assert by_key[str(org1.id)] == 2
    assert by_key[str(org2.id)] == 1
    assert sum(row["count"] for row in rows) == 3


def test_headcount_by_position(synced, provision):
    tenant, owner = _setup(provision, "hrrep3")
    slug = "hrrep3"
    pos = _post("/api/hr/positions", owner, {"title": "Engineer"}, slug=slug).json()
    _hire(owner, slug, "A", "2026-01-01", position_id=pos["id"])
    _hire(owner, slug, "B", "2026-01-01")

    r = _get("/api/hr/reports/headcount?group_by=position", owner, slug=slug)
    assert r.status_code == 200
    rows = r.json()
    by_key = {row["key"]: row["count"] for row in rows}
    assert by_key[pos["id"]] == 1
    assert by_key.get(None) == 1


def test_headcount_invalid_group_by_422(synced, provision):
    _, owner = _setup(provision, "hrrep4")
    r = _get("/api/hr/reports/headcount?group_by=bogus", owner, slug="hrrep4")
    assert r.status_code == 422


def test_turnover_counts_hires_and_terminations_in_range(synced, provision):
    tenant, owner = _setup(provision, "hrrep5")
    slug = "hrrep5"
    in_range_hire = _hire(owner, slug, "A", "2026-03-01")
    _hire(owner, slug, "B", "2025-12-01")  # out of range hire
    in_range_term = _hire(owner, slug, "C", "2024-01-01")
    out_range_term = _hire(owner, slug, "D", "2024-01-01")
    _terminate(owner, slug, in_range_term["id"], "2026-04-01")
    _terminate(owner, slug, out_range_term["id"], "2026-08-01")

    r = _get(
        "/api/hr/reports/turnover?start=2026-01-01&end=2026-06-30", owner, slug=slug
    )
    assert r.status_code == 200
    body = r.json()
    assert body["hires"] == 1
    assert body["terminations"] == 1
    assert body["net"] == 0
    assert in_range_hire["hire_date"] == "2026-03-01"


def test_turnover_missing_start_or_end_422(synced, provision):
    _, owner = _setup(provision, "hrrep6")
    slug = "hrrep6"
    r1 = _get("/api/hr/reports/turnover?end=2026-06-30", owner, slug=slug)
    assert r1.status_code == 422
    r2 = _get("/api/hr/reports/turnover?start=2026-01-01", owner, slug=slug)
    assert r2.status_code == 422
    r3 = _get("/api/hr/reports/turnover", owner, slug=slug)
    assert r3.status_code == 422


def test_reports_require_hr_report_read_403(synced, provision):
    tenant, owner = _setup(provision, "hrrep7")
    slug = "hrrep7"
    _, tok = _add_user(tenant, "u@hrrep7.test", ["hr_employee"])
    r1 = _get("/api/hr/reports/headcount", tok, slug=slug)
    assert r1.status_code == 403
    r2 = _get("/api/hr/reports/turnover?start=2026-01-01&end=2026-06-30", tok, slug=slug)
    assert r2.status_code == 403


def test_empty_tenant_headcount_and_turnover(synced, provision):
    _, owner = _setup(provision, "hrrep8")
    slug = "hrrep8"
    r1 = _get("/api/hr/reports/headcount", owner, slug=slug)
    assert r1.status_code == 200
    assert r1.json() == []
    r2 = _get(
        "/api/hr/reports/turnover?start=2026-01-01&end=2026-06-30", owner, slug=slug
    )
    assert r2.status_code == 200
    assert r2.json() == {"hires": 0, "terminations": 0, "net": 0}

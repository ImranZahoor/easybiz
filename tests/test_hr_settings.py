import datetime
import uuid

from django_tenants.utils import tenant_context

from easybiz.core.settings import service as settings_service
from tests.test_hr_positions_api import _get, _post, _setup


def _employee_body(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    body.update(over)
    return body


def test_hr_appears_in_settings_namespaces(synced, provision):
    tenant, _ = _setup(provision, "hrset1")
    with tenant_context(tenant):
        namespaces = {n["namespace"] for n in settings_service.list_namespaces()}
    assert "hr" in namespaces


def test_expiring_default_window_reads_the_setting(synced, provision):
    tenant, owner = _setup(provision, "hrset2")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrset2").json()["id"]
    in_20 = (datetime.date.today() + datetime.timedelta(days=20)).isoformat()
    _post(
        f"/api/hr/employees/{eid}/documents",
        owner,
        {"kind": "visa", "name": "Visa", "expiry_date": in_20},
        slug="hrset2",
    )
    # Default window is 30 → the 20-day doc shows (no within_days passed).
    rows = _get("/api/hr/documents/expiring", owner, slug="hrset2").json()
    assert any(d["name"] == "Visa" for d in rows)
    # Narrow the window via the HR setting → the 20-day doc is now outside it.
    with tenant_context(tenant):
        settings_service.put_settings("hr", {"document_expiry_alert_days": 10}, uuid.uuid4())
    rows = _get("/api/hr/documents/expiring", owner, slug="hrset2").json()
    assert all(d["name"] != "Visa" for d in rows)


def test_probation_default_applied_on_hire(synced, provision):
    tenant, owner = _setup(provision, "hrset3")
    with tenant_context(tenant):
        settings_service.put_settings("hr", {"probation_period_days": 90}, uuid.uuid4())
    # No probation_end provided → auto-set to hire_date + 90 days.
    created = _post(
        "/api/hr/employees", owner, _employee_body(hire_date="2026-01-01"), slug="hrset3"
    ).json()
    assert created["probation_end"] == "2026-04-01"
    # An explicitly supplied probation_end is respected, not overridden.
    other = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-002", hire_date="2026-01-01", probation_end="2026-02-15"),
        slug="hrset3",
    ).json()
    assert other["probation_end"] == "2026-02-15"

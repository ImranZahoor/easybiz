from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from tests.test_hr_employees_api import _employee_body
from tests.test_hr_positions_api import _get, _patch, _post, _setup


def test_terminate_sets_status_and_date_and_publishes_event(synced, provision):
    tenant, owner = _setup(provision, "hrt1")
    eid = _post("/api/hr/employees", owner, _employee_body(employee_no="E-001"), slug="hrt1").json()["id"]
    r = _post(
        f"/api/hr/employees/{eid}/terminate",
        owner,
        {"effective_date": "2026-12-10", "note": "resigned"},
        slug="hrt1",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "terminated"
    assert body["termination_date"] == "2026-12-10"

    with tenant_context(tenant):
        events = OutboxEvent.objects.filter(name="hr.employee.terminated")
        assert events.count() == 1
        payload = events.first().payload
        assert payload["employee_id"] == eid
        assert payload["effective_date"] == "2026-12-10"
        assert "user_id" in payload


def test_terminate_writes_history_row(synced, provision):
    tenant, owner = _setup(provision, "hrt2")
    eid = _post("/api/hr/employees", owner, _employee_body(employee_no="E-002"), slug="hrt2").json()["id"]
    _post(
        f"/api/hr/employees/{eid}/terminate",
        owner,
        {"effective_date": "2026-12-10"},
        slug="hrt2",
    )
    history = _get(f"/api/hr/employees/{eid}/history", owner, slug="hrt2").json()
    assert len(history) == 1
    assert history[0]["kind"] == "terminated"
    assert history[0]["effective_date"] == "2026-12-10"


def test_terminate_already_terminated_409_no_second_event(synced, provision):
    tenant, owner = _setup(provision, "hrt3")
    eid = _post("/api/hr/employees", owner, _employee_body(employee_no="E-003"), slug="hrt3").json()["id"]
    _post(
        f"/api/hr/employees/{eid}/terminate", owner, {"effective_date": "2026-12-10"}, slug="hrt3"
    )
    r = _post(
        f"/api/hr/employees/{eid}/terminate", owner, {"effective_date": "2026-12-11"}, slug="hrt3"
    )
    assert r.status_code == 409
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.terminated").count() == 1


def test_history_lists_newest_first(synced, provision):
    tenant, owner = _setup(provision, "hrt4")
    eid = _post("/api/hr/employees", owner, _employee_body(employee_no="E-004"), slug="hrt4").json()["id"]
    _patch(f"/api/hr/employees/{eid}", owner, {"org_unit_id": None}, slug="hrt4")
    _post(
        f"/api/hr/employees/{eid}/terminate", owner, {"effective_date": "2026-12-10"}, slug="hrt4"
    )
    history = _get(f"/api/hr/employees/{eid}/history", owner, slug="hrt4").json()
    assert history[0]["kind"] == "terminated"


def test_transfer_patch_appends_transferred_event(synced, provision):
    from easybiz.core.org import service as org

    tenant, owner = _setup(provision, "hrt5")
    with tenant_context(tenant):
        unit1 = org.create_unit("Unit 1")
        unit2 = org.create_unit("Unit 2")
    eid = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-005", org_unit_id=str(unit1.id)),
        slug="hrt5",
    ).json()["id"]
    r = _patch(f"/api/hr/employees/{eid}", owner, {"org_unit_id": str(unit2.id)}, slug="hrt5")
    assert r.status_code == 200
    history = _get(f"/api/hr/employees/{eid}/history", owner, slug="hrt5").json()
    assert len(history) == 1
    assert history[0]["kind"] == "transferred"
    assert history[0]["from_value"] == str(unit1.id)
    assert history[0]["to_value"] == str(unit2.id)


def test_promotion_patch_appends_promoted_event(synced, provision):
    tenant, owner = _setup(provision, "hrt6")
    pos1 = _post("/api/hr/positions", owner, {"title": "Engineer"}, slug="hrt6").json()
    pos2 = _post("/api/hr/positions", owner, {"title": "Senior Engineer"}, slug="hrt6").json()
    eid = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-006", position_id=pos1["id"]),
        slug="hrt6",
    ).json()["id"]
    r = _patch(f"/api/hr/employees/{eid}", owner, {"position_id": pos2["id"]}, slug="hrt6")
    assert r.status_code == 200
    history = _get(f"/api/hr/employees/{eid}/history", owner, slug="hrt6").json()
    assert len(history) == 1
    assert history[0]["kind"] == "promoted"
    assert history[0]["from_value"] == pos1["id"]
    assert history[0]["to_value"] == pos2["id"]


def test_terminate_requires_manage_perm_403(synced, provision):
    from tests.test_hr_positions_api import _add_user

    tenant, owner = _setup(provision, "hrt7")
    eid = _post("/api/hr/employees", owner, _employee_body(employee_no="E-007"), slug="hrt7").json()["id"]
    _, tok = _add_user(tenant, "u@hrt7.test", ["hr_manager"])
    r = _post(
        f"/api/hr/employees/{eid}/terminate", tok, {"effective_date": "2026-12-10"}, slug="hrt7"
    )
    assert r.status_code == 403

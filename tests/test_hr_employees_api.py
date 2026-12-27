from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from tests.test_hr_positions_api import _add_user, _get, _patch, _post, _setup


def _employee_body(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    body.update(over)
    return body


def test_create_employee(synced, provision):
    _, owner = _setup(provision, "hre1")
    r = _post("/api/hr/employees", owner, _employee_body(), slug="hre1")
    assert r.status_code == 201
    body = r.json()
    assert body["employee_no"] == "E-001"
    assert body["status"] == "active"
    assert body["custom"] == {}
    assert body["first_name"] == "Ada" and body["last_name"] == "Lovelace"


def test_probation_end_round_trips_through_create_and_patch(synced, provision):
    _, owner = _setup(provision, "hreprob")
    created = _post(
        "/api/hr/employees", owner, _employee_body(probation_end="2026-07-15"), slug="hreprob"
    ).json()
    assert created["probation_end"] == "2026-07-15"
    patched = _patch(
        f"/api/hr/employees/{created['id']}", owner, {"probation_end": "2026-08-01"}, slug="hreprob"
    ).json()
    assert patched["probation_end"] == "2026-08-01"


def test_list_and_get_employee(synced, provision):
    _, owner = _setup(provision, "hre2")
    created = _post("/api/hr/employees", owner, _employee_body(), slug="hre2").json()
    listed = _get("/api/hr/employees", owner, slug="hre2").json()
    assert any(e["id"] == created["id"] for e in listed)
    fetched = _get(f"/api/hr/employees/{created['id']}", owner, slug="hre2").json()
    assert fetched["id"] == created["id"]
    assert fetched["employee_no"] == "E-001"


def test_patch_employee_updates_field(synced, provision):
    _, owner = _setup(provision, "hre3")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hre3").json()["id"]
    r = _patch(f"/api/hr/employees/{eid}", owner, {"last_name": "King"}, slug="hre3")
    assert r.status_code == 200
    assert r.json()["last_name"] == "King"
    assert r.json()["first_name"] == "Ada"  # untouched


def test_duplicate_employee_no_409(synced, provision):
    _, owner = _setup(provision, "hre4")
    _post("/api/hr/employees", owner, _employee_body(employee_no="DUP"), slug="hre4")
    r = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="DUP", first_name="Grace"),
        slug="hre4",
    )
    assert r.status_code == 409


def test_second_live_employee_for_same_user_409(synced, provision):
    tenant, owner = _setup(provision, "hre5")
    u, _ = _add_user(tenant, "u@hre5.test", [])
    _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-100", user_id=str(u.id)),
        slug="hre5",
    )
    r = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-101", user_id=str(u.id)),
        slug="hre5",
    )
    assert r.status_code == 409


def test_bad_org_unit_id_rejected(synced, provision):
    _, owner = _setup(provision, "hre6")
    r = _post(
        "/api/hr/employees",
        owner,
        _employee_body(org_unit_id="00000000-0000-0000-0000-000000000000"),
        slug="hre6",
    )
    assert r.status_code == 404


def test_list_employees_requires_read_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hre7")
    _, tok = _add_user(tenant, "u@hre7.test", [])
    r = _get("/api/hr/employees", tok, slug="hre7")
    assert r.status_code == 403


def test_me_returns_own_employee_and_404_for_non_employee(synced, provision):
    tenant, owner = _setup(provision, "hre8")
    u, tok = _add_user(tenant, "u@hre8.test", [])
    _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-200", user_id=str(u.id)),
        slug="hre8",
    )
    r = _get("/api/hr/me", tok, slug="hre8")
    assert r.status_code == 200
    assert r.json()["user_id"] == str(u.id)

    _, tok_other = _add_user(tenant, "other@hre8.test", [])
    r2 = _get("/api/hr/me", tok_other, slug="hre8")
    assert r2.status_code == 404


def test_manager_ref_resolves_to_employee_label(synced, provision):
    _, owner = _setup(provision, "hre10")
    mgr = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="M-1", first_name="Grace", last_name="Hopper"),
        slug="hre10",
    ).json()
    report = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="R-1", manager_id=mgr["id"]),
        slug="hre10",
    ).json()
    assert report["manager_id"] == mgr["id"]
    # manager_id is an EMPLOYEE id, so its Ref label is the manager's name, not the raw UUID
    assert report["manager"]["id"] == mgr["id"]
    assert report["manager"]["label"] == "Grace Hopper"

    fetched = _get(f"/api/hr/employees/{report['id']}", owner, slug="hre10").json()
    assert fetched["manager"]["label"] == "Grace Hopper"


def test_noop_patch_publishes_no_event(synced, provision):
    tenant, owner = _setup(provision, "hre11")
    created = _post("/api/hr/employees", owner, _employee_body(employee_no="E-400"), slug="hre11")
    eid = created.json()["id"]
    with tenant_context(tenant):
        before = OutboxEvent.objects.filter(name="hr.employee.updated").count()
    r = _patch(f"/api/hr/employees/{eid}", owner, {}, slug="hre11")
    assert r.status_code == 200
    with tenant_context(tenant):
        after = OutboxEvent.objects.filter(name="hr.employee.updated").count()
    assert after == before  # a no-op patch emits nothing


def test_create_and_update_publish_events(synced, provision):
    tenant, owner = _setup(provision, "hre9")
    r = _post("/api/hr/employees", owner, _employee_body(employee_no="E-300"), slug="hre9")
    created = r.json()
    with tenant_context(tenant):
        ev = OutboxEvent.objects.filter(name="hr.employee.hired").first()
        assert ev is not None
        assert ev.payload["employee_id"] == created["id"]
        assert set(ev.payload) == {"employee_id", "user_id"}

    _patch(f"/api/hr/employees/{created['id']}", owner, {"last_name": "Byron"}, slug="hre9")
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.updated").exists()


def _org_unit(owner, slug, name, kind):
    return _post("/api/core/org-units", owner, {"name": name, "kind": kind}, slug=slug).json()["id"]


def test_employee_org_unit_must_be_a_department(synced, provision):
    _, owner = _setup(provision, "hreorg")
    dept = _org_unit(owner, "hreorg", "Platform", "department")
    div = _org_unit(owner, "hreorg", "Engineering", "division")
    ok = _post("/api/hr/employees", owner, _employee_body(org_unit_id=dept), slug="hreorg")
    assert ok.status_code == 201
    bad = _post(
        "/api/hr/employees", owner, _employee_body(employee_no="E-002", org_unit_id=div), slug="hreorg"
    )
    assert bad.status_code == 422


def test_employee_edit_not_blocked_when_assigned_node_retyped(synced, provision):
    _, owner = _setup(provision, "hreorg2")
    dept = _org_unit(owner, "hreorg2", "Platform", "department")
    eid = _post("/api/hr/employees", owner, _employee_body(org_unit_id=dept), slug="hreorg2").json()["id"]
    # admin later re-types the node away from department — incumbents keep their assignment
    _patch(f"/api/core/org-units/{dept}", owner, {"kind": "team"}, slug="hreorg2")
    r = _patch(f"/api/hr/employees/{eid}", owner, {"last_name": "King"}, slug="hreorg2")
    assert r.status_code == 200 and r.json()["last_name"] == "King"


def test_employee_edit_resending_current_retyped_node_is_allowed(synced, provision):
    # The real detail form is NOT diff-based: it resends org_unit_id on every save. Re-sending the
    # employee's CURRENT node (even after it was re-typed off department) must not 422.
    _, owner = _setup(provision, "hreorg3")
    dept = _org_unit(owner, "hreorg3", "Platform", "department")
    eid = _post("/api/hr/employees", owner, _employee_body(org_unit_id=dept), slug="hreorg3").json()["id"]
    _patch(f"/api/core/org-units/{dept}", owner, {"kind": "division"}, slug="hreorg3")
    r = _patch(
        f"/api/hr/employees/{eid}", owner, {"org_unit_id": dept, "last_name": "King"}, slug="hreorg3"
    )
    assert r.status_code == 200 and r.json()["last_name"] == "King"


def test_employee_edit_changing_to_a_nondepartment_node_is_rejected(synced, provision):
    _, owner = _setup(provision, "hreorg4")
    dept = _org_unit(owner, "hreorg4", "Platform", "department")
    div = _org_unit(owner, "hreorg4", "Engineering", "division")
    eid = _post("/api/hr/employees", owner, _employee_body(org_unit_id=dept), slug="hreorg4").json()["id"]
    r = _patch(f"/api/hr/employees/{eid}", owner, {"org_unit_id": div}, slug="hreorg4")
    assert r.status_code == 422

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _employee_body(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    body.update(over)
    return body


def _field_body(**over):
    body = {"key": "level", "label": "Level", "kind": "number"}
    body.update(over)
    return body


def test_register_custom_field(synced, provision):
    _, owner = _setup(provision, "hcf1")
    r = _post("/api/hr/custom-fields", owner, _field_body(), slug="hcf1")
    assert r.status_code == 201
    body = r.json()
    assert body["key"] == "level" and body["kind"] == "number" and body["is_active"] is True


def test_list_custom_fields_includes_created(synced, provision):
    _, owner = _setup(provision, "hcf2")
    _post("/api/hr/custom-fields", owner, _field_body(), slug="hcf2")
    keys = [f["key"] for f in _get("/api/hr/custom-fields", owner, slug="hcf2").json()]
    assert "level" in keys


def test_register_custom_field_without_manage_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hcf3")
    _, tok = _add_user(tenant, "u@hcf3.test", ["hr_manager"])  # read-only role
    r = _post("/api/hr/custom-fields", tok, _field_body(), slug="hcf3")
    assert r.status_code == 403


def test_employee_create_with_valid_custom_values_passes(synced, provision):
    _, owner = _setup(provision, "hcf4")
    _post("/api/hr/custom-fields", owner, _field_body(), slug="hcf4")
    r = _post(
        "/api/hr/employees", owner, _employee_body(custom={"level": 3}), slug="hcf4"
    )
    assert r.status_code == 201
    assert r.json()["custom"] == {"level": 3}


def test_employee_create_with_unregistered_key_422(synced, provision):
    tenant, owner = _setup(provision, "hcf5")
    r = _post(
        "/api/hr/employees", owner, _employee_body(custom={"nope": "x"}), slug="hcf5"
    )
    assert r.status_code == 422
    assert "nope" in r.json()["detail"]
    with tenant_context(tenant):
        assert not Employee.objects.filter(employee_no="E-001").exists()


def test_employee_create_with_wrong_typed_value_422(synced, provision):
    tenant, owner = _setup(provision, "hcf6")
    _post("/api/hr/custom-fields", owner, _field_body(), slug="hcf6")
    r = _post(
        "/api/hr/employees", owner, _employee_body(custom={"level": "five"}), slug="hcf6"
    )
    assert r.status_code == 422
    assert "level" in r.json()["detail"]
    with tenant_context(tenant):
        assert not Employee.objects.filter(employee_no="E-001").exists()


def test_employee_update_with_unregistered_key_422(synced, provision):
    _, owner = _setup(provision, "hcf7")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hcf7").json()["id"]
    from tests.test_hr_positions_api import _patch

    r = _patch(f"/api/hr/employees/{eid}", owner, {"custom": {"nope": "x"}}, slug="hcf7")
    assert r.status_code == 422
    assert "nope" in r.json()["detail"]


def test_employee_update_with_valid_custom_passes(synced, provision):
    _, owner = _setup(provision, "hcf8")
    _post("/api/hr/custom-fields", owner, _field_body(), slug="hcf8")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hcf8").json()["id"]
    from tests.test_hr_positions_api import _patch

    r = _patch(f"/api/hr/employees/{eid}", owner, {"custom": {"level": 7}}, slug="hcf8")
    assert r.status_code == 200
    assert r.json()["custom"] == {"level": 7}


def test_enum_custom_field_validates_options(synced, provision):
    _, owner = _setup(provision, "hcf9")
    _post(
        "/api/hr/custom-fields",
        owner,
        _field_body(key="tier", label="Tier", kind="enum", options=["gold", "silver"]),
        slug="hcf9",
    )
    ok = _post(
        "/api/hr/employees", owner, _employee_body(custom={"tier": "gold"}), slug="hcf9"
    )
    assert ok.status_code == 201
    bad = _post(
        "/api/hr/employees",
        owner,
        _employee_body(employee_no="E-002", custom={"tier": "bronze"}),
        slug="hcf9",
    )
    assert bad.status_code == 422

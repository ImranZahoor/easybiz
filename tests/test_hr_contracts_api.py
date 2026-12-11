from django_tenants.utils import tenant_context

from easybiz.core.audit.models import AuditLog
from tests.test_hr_positions_api import _add_user, _delete, _get, _patch, _post, _setup


def _employee_body(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    body.update(over)
    return body


def _contract_body(**over):
    body = {
        "kind": "permanent",
        "start_date": "2026-01-15",
        "end_date": None,
        "weekly_hours": "40.00",
    }
    body.update(over)
    return body


def _mk_employee(owner, no, slug):
    """Create an employee and return its id."""
    return _post("/api/hr/employees", owner, _employee_body(employee_no=no), slug=slug).json()["id"]


def test_add_contract_appears_in_list(synced, provision):
    _, owner = _setup(provision, "hrc1")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc1").json()["id"]
    r = _post(f"/api/hr/employees/{eid}/contracts", owner, _contract_body(), slug="hrc1")
    assert r.status_code == 201
    body = r.json()
    assert body["kind"] == "permanent"
    assert body["weekly_hours"] == "40.00"

    listed = _get(f"/api/hr/employees/{eid}/contracts", owner, slug="hrc1").json()
    assert any(c["id"] == body["id"] for c in listed)


def test_patch_contract(synced, provision):
    _, owner = _setup(provision, "hrc2")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc2").json()["id"]
    cid = _post(f"/api/hr/employees/{eid}/contracts", owner, _contract_body(), slug="hrc2").json()["id"]
    r = _patch(
        f"/api/hr/employees/{eid}/contracts/{cid}", owner, {"kind": "fixed_term"}, slug="hrc2"
    )
    assert r.status_code == 200
    assert r.json()["kind"] == "fixed_term"
    assert r.json()["weekly_hours"] == "40.00"  # untouched


def test_delete_contract(synced, provision):
    _, owner = _setup(provision, "hrc3")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc3").json()["id"]
    cid = _post(f"/api/hr/employees/{eid}/contracts", owner, _contract_body(), slug="hrc3").json()["id"]
    r = _delete(f"/api/hr/employees/{eid}/contracts/{cid}", owner, slug="hrc3")
    assert r.status_code == 204
    listed = _get(f"/api/hr/employees/{eid}/contracts", owner, slug="hrc3").json()
    assert all(c["id"] != cid for c in listed)


def test_delete_contract_writes_audit_row(synced, provision):
    tenant, owner = _setup(provision, "hrc9")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc9").json()["id"]
    cid = _post(f"/api/hr/employees/{eid}/contracts", owner, _contract_body(), slug="hrc9").json()["id"]
    r = _delete(f"/api/hr/employees/{eid}/contracts/{cid}", owner, slug="hrc9")
    assert r.status_code == 204
    with tenant_context(tenant):
        assert AuditLog.objects.filter(action="hr.contract.deleted", entity_id=cid).exists()


def test_noop_patch_contract_writes_no_audit_row(synced, provision):
    tenant, owner = _setup(provision, "hrc10")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc10").json()["id"]
    cid = _post(f"/api/hr/employees/{eid}/contracts", owner, _contract_body(), slug="hrc10").json()["id"]
    r = _patch(f"/api/hr/employees/{eid}/contracts/{cid}", owner, {}, slug="hrc10")
    assert r.status_code == 200
    with tenant_context(tenant):
        assert not AuditLog.objects.filter(action="hr.contract.updated", entity_id=cid).exists()


def test_contract_read_requires_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrc4")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc4").json()["id"]
    _, tok = _add_user(tenant, "u@hrc4.test", [])
    r = _get(f"/api/hr/employees/{eid}/contracts", tok, slug="hrc4")
    assert r.status_code == 403


def test_contract_list_requires_contract_read_not_employee_read_403(synced, provision):
    """A token with hr.employee.read but not hr.contract.read must be 403 on contracts."""
    tenant, owner = _setup(provision, "hrc5")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc5").json()["id"]
    _, tok = _add_user(tenant, "u@hrc5.test", ["hr_manager"])  # hr.employee.read only
    r = _get(f"/api/hr/employees/{eid}/contracts", tok, slug="hrc5")
    assert r.status_code == 403


def test_contract_write_requires_manage_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrc6")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrc6").json()["id"]
    _, tok = _add_user(tenant, "u@hrc6.test", ["hr_manager"])  # read-only role, no contract perms
    r = _post(f"/api/hr/employees/{eid}/contracts", tok, _contract_body(), slug="hrc6")
    assert r.status_code == 403


def test_patch_contract_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrc7")
    e1 = _mk_employee(owner, "A-1", "hrc7")
    e2 = _mk_employee(owner, "A-2", "hrc7")
    cid = _post(f"/api/hr/employees/{e1}/contracts", owner, _contract_body(), slug="hrc7").json()["id"]

    r = _patch(
        f"/api/hr/employees/{e2}/contracts/{cid}", owner, {"kind": "contractor"}, slug="hrc7"
    )
    assert r.status_code == 404
    unchanged = _get(f"/api/hr/employees/{e1}/contracts", owner, slug="hrc7").json()
    assert unchanged[0]["kind"] == "permanent"  # untouched


def test_delete_contract_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrc8")
    e1 = _mk_employee(owner, "A-1", "hrc8")
    e2 = _mk_employee(owner, "A-2", "hrc8")
    cid = _post(f"/api/hr/employees/{e1}/contracts", owner, _contract_body(), slug="hrc8").json()["id"]

    r = _delete(f"/api/hr/employees/{e2}/contracts/{cid}", owner, slug="hrc8")
    assert r.status_code == 404
    still_there = _get(f"/api/hr/employees/{e1}/contracts", owner, slug="hrc8").json()
    assert any(c["id"] == cid for c in still_there)  # not deleted

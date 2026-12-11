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


def _ess_member(provision, slug):
    """Provision a tenant, link a member to an employee; return (tenant, owner, tok, eid)."""
    tenant, owner = _setup(provision, slug)
    u, tok = _add_user(tenant, f"ess@{slug}.test", ["hr_employee"])
    eid = _post(
        "/api/hr/employees", owner, _employee_body(user_id=str(u.id)), slug=slug
    ).json()["id"]
    return tenant, owner, tok, eid


def test_patch_me_updates_safe_fields(synced, provision):
    _, _, tok, _ = _ess_member(provision, "em1")
    r = _patch(
        "/api/hr/me",
        tok,
        {"phone": "555-1111", "address_line1": "1 Main St", "emergency_name": "Bob"},
        slug="em1",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["phone"] == "555-1111"
    assert body["address_line1"] == "1 Main St"
    assert body["emergency_name"] == "Bob"

    fetched = _get("/api/hr/me", tok, slug="em1").json()
    assert fetched["phone"] == "555-1111"
    assert fetched["address_line1"] == "1 Main St"
    assert fetched["emergency_name"] == "Bob"


def test_patch_me_cannot_escalate_protected_fields(synced, provision):
    tenant, owner, tok, eid = _ess_member(provision, "em2")
    other = _post(
        "/api/hr/employees", owner, _employee_body(employee_no="E-999"), slug="em2"
    ).json()
    before = _get(f"/api/hr/employees/{eid}", owner, slug="em2").json()

    r = _patch(
        "/api/hr/me",
        tok,
        {
            "phone": "555-2222",
            "org_unit_id": other["id"],
            "status": "terminated",
            "bank_ref": "HACK",
            "email": "evil@x",
            "employee_no": "X",
        },
        slug="em2",
    )
    assert r.status_code == 200

    after = _get(f"/api/hr/employees/{eid}", owner, slug="em2").json()
    assert after["phone"] == "555-2222"  # the one safe field did change
    assert after["org_unit_id"] == before["org_unit_id"]
    assert after["status"] == before["status"]
    assert after["bank_ref"] == before["bank_ref"]
    assert after["email"] == before["email"]
    assert after["employee_no"] == before["employee_no"]


def test_patch_me_custom_gate(synced, provision):
    tenant, owner, tok, eid = _ess_member(provision, "em3")
    _post(
        "/api/hr/custom-fields",
        owner,
        {
            "key": "tshirt_size",
            "label": "T-Shirt Size",
            "kind": "string",
            "employee_editable": True,
        },
        slug="em3",
    )
    _post(
        "/api/hr/custom-fields",
        owner,
        {
            "key": "clearance_level",
            "label": "Clearance",
            "kind": "string",
            "employee_editable": False,
        },
        slug="em3",
    )
    # owner seeds a non-employee-editable custom key first
    seeded = _patch(
        f"/api/hr/employees/{eid}", owner, {"custom": {"clearance_level": "secret"}}, slug="em3"
    )
    assert seeded.status_code == 200

    # ESS member patches an employee-editable key; the seeded key must survive the merge
    r = _patch("/api/hr/me", tok, {"custom": {"tshirt_size": "L"}}, slug="em3")
    assert r.status_code == 200
    assert r.json()["custom"] == {"clearance_level": "secret", "tshirt_size": "L"}

    # not employee-editable -> 422
    r2 = _patch("/api/hr/me", tok, {"custom": {"clearance_level": "top"}}, slug="em3")
    assert r2.status_code == 422

    # unregistered -> 422
    r3 = _patch("/api/hr/me", tok, {"custom": {"unregistered": "x"}}, slug="em3")
    assert r3.status_code == 422

    # rejected patches must not have mutated custom
    after = _get(f"/api/hr/employees/{eid}", owner, slug="em3").json()
    assert after["custom"] == {"clearance_level": "secret", "tshirt_size": "L"}


def test_patch_me_explicit_null_is_noop(synced, provision):
    _, _, tok, _ = _ess_member(provision, "em5")
    _patch("/api/hr/me", tok, {"phone": "555-7777"}, slug="em5")
    r = _patch("/api/hr/me", tok, {"phone": None}, slug="em5")
    assert r.status_code == 200
    assert r.json()["phone"] == "555-7777"
    assert _get("/api/hr/me", tok, slug="em5").json()["phone"] == "555-7777"


def test_patch_me_non_employee_404(synced, provision):
    tenant, _ = _setup(provision, "em4")
    _, tok = _add_user(tenant, "noemp@em4.test", ["hr_employee"])
    r = _patch("/api/hr/me", tok, {"phone": "555-3333"}, slug="em4")
    assert r.status_code == 404

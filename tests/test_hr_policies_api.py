from tests.test_hr_positions_api import _add_user, _get, _patch, _post, _setup


def _policy_body(**over):
    body = {"code": "CODE-OF-CONDUCT", "name": "Code of Conduct"}
    body.update(over)
    return body


def _mk_employee_for(owner, user_id, no, slug):
    """Create an employee linked to `user_id` and return its id."""
    body = {
        "employee_no": no,
        "user_id": str(user_id),
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    return _post("/api/hr/employees", owner, body, slug=slug).json()["id"]


def test_create_policy_and_list(synced, provision):
    _, owner = _setup(provision, "hrp1")
    r = _post("/api/hr/policies", owner, _policy_body(), slug="hrp1")
    assert r.status_code == 201
    body = r.json()
    assert body["code"] == "CODE-OF-CONDUCT" and body["version"] == "1" and body["is_active"]

    listed = _get("/api/hr/policies", owner, slug="hrp1").json()
    assert any(p["id"] == body["id"] for p in listed)


def test_duplicate_policy_code_409(synced, provision):
    _, owner = _setup(provision, "hrp2")
    _post("/api/hr/policies", owner, _policy_body(), slug="hrp2")
    r = _post("/api/hr/policies", owner, _policy_body(), slug="hrp2")
    assert r.status_code == 409


def test_create_policy_without_settings_manage_403(synced, provision):
    tenant, _ = _setup(provision, "hrp3")
    _, tok = _add_user(tenant, "u@hrp3.test", ["hr_employee"])
    r = _post("/api/hr/policies", tok, _policy_body(), slug="hrp3")
    assert r.status_code == 403


def test_list_policies_any_authenticated_member(synced, provision):
    tenant, owner = _setup(provision, "hrp4")
    _post("/api/hr/policies", owner, _policy_body(), slug="hrp4")
    _, tok = _add_user(tenant, "u@hrp4.test", ["hr_employee"])
    r = _get("/api/hr/policies", tok, slug="hrp4")
    assert r.status_code == 200
    assert any(p["code"] == "CODE-OF-CONDUCT" for p in r.json())


def test_ack_policy_records_ack(synced, provision):
    tenant, owner = _setup(provision, "hrp5")
    pid = _post("/api/hr/policies", owner, _policy_body(), slug="hrp5").json()["id"]
    user, tok = _add_user(tenant, "u@hrp5.test", ["hr_employee"])
    _mk_employee_for(owner, user.id, "E-1", "hrp5")

    r = _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp5")
    assert r.status_code in (200, 201)
    assert r.json()["version"] == "1"

    acks = _get(f"/api/hr/policies/{pid}/acks", owner, slug="hrp5").json()
    assert len(acks) == 1


def test_reack_same_version_is_idempotent(synced, provision):
    tenant, owner = _setup(provision, "hrp6")
    pid = _post("/api/hr/policies", owner, _policy_body(), slug="hrp6").json()["id"]
    user, tok = _add_user(tenant, "u@hrp6.test", ["hr_employee"])
    _mk_employee_for(owner, user.id, "E-1", "hrp6")

    _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp6")
    _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp6")

    acks = _get(f"/api/hr/policies/{pid}/acks", owner, slug="hrp6").json()
    assert len(acks) == 1


def test_ack_new_version_creates_second_row(synced, provision):
    tenant, owner = _setup(provision, "hrp7")
    pid = _post("/api/hr/policies", owner, _policy_body(), slug="hrp7").json()["id"]
    user, tok = _add_user(tenant, "u@hrp7.test", ["hr_employee"])
    _mk_employee_for(owner, user.id, "E-1", "hrp7")

    _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp7")
    _patch(f"/api/hr/policies/{pid}", owner, {"version": "2"}, slug="hrp7")
    _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp7")

    acks = _get(f"/api/hr/policies/{pid}/acks", owner, slug="hrp7").json()
    assert len(acks) == 2
    versions = sorted(a["version"] for a in acks)
    assert versions == ["1", "2"]


def test_ack_by_non_employee_404(synced, provision):
    tenant, owner = _setup(provision, "hrp8")
    pid = _post("/api/hr/policies", owner, _policy_body(), slug="hrp8").json()["id"]
    _, tok = _add_user(tenant, "u@hrp8.test", ["hr_employee"])

    r = _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrp8")
    assert r.status_code == 404
    assert r.json()["detail"] == "not an employee"


def test_my_policy_acks_returns_the_callers_own_acks(synced, provision):
    tenant, owner = _setup(provision, "hrpme1")
    pid = _post("/api/hr/policies", owner, _policy_body(), slug="hrpme1").json()["id"]
    user, tok = _add_user(tenant, "u@hrpme1.test", ["hr_employee"])
    _mk_employee_for(owner, user.id, "E-1", "hrpme1")

    assert _get("/api/hr/me/policy-acks", tok, slug="hrpme1").json() == []

    _post(f"/api/hr/policies/{pid}/ack", tok, {}, slug="hrpme1")
    mine = _get("/api/hr/me/policy-acks", tok, slug="hrpme1").json()
    assert len(mine) == 1
    assert mine[0]["policy_id"] == pid


def test_my_policy_acks_empty_when_caller_is_not_an_employee(synced, provision):
    _, owner = _setup(provision, "hrpme2")  # tenant owner is not linked to an employee
    assert _get("/api/hr/me/policy-acks", owner, slug="hrpme2").json() == []

from tests.test_hr_positions_api import _add_user, _get, _patch, _post, _setup


def _make_employee(owner, slug, employee_no, manager_id=None, user_id=None):
    body = {
        "employee_no": employee_no,
        "first_name": employee_no,
        "last_name": "Test",
        "hire_date": "2020-01-01",
    }
    if manager_id is not None:
        body["manager_id"] = manager_id
    if user_id is not None:
        body["user_id"] = str(user_id)
    r = _post("/api/hr/employees", owner, body, slug=slug)
    assert r.status_code == 201, r.content
    return r.json()


def test_reports_transitive_and_excludes_self(synced, provision):
    tenant, owner = _setup(provision, "hrmss1")
    slug = "hrmss1"
    user_a, token_a = _add_user(tenant, "a@hrmss1.test", [])
    a = _make_employee(owner, slug, "A", user_id=user_a.id)
    b = _make_employee(owner, slug, "B", manager_id=a["id"])
    c = _make_employee(owner, slug, "C", manager_id=b["id"])
    d = _make_employee(owner, slug, "D", manager_id=c["id"])

    r = _get("/api/hr/me/reports", token_a, slug=slug)
    assert r.status_code == 200
    ids = {e["id"] for e in r.json()}
    assert ids == {b["id"], c["id"], d["id"]}
    assert a["id"] not in ids


def test_reports_payload_omits_bank_ref_and_pii(synced, provision):
    tenant, owner = _setup(provision, "hrmss7")
    slug = "hrmss7"
    user_a, token_a = _add_user(tenant, "a@hrmss7.test", [])
    a = _make_employee(owner, slug, "A", user_id=user_a.id)
    _make_employee(owner, slug, "B", manager_id=a["id"])

    r = _get("/api/hr/me/reports", token_a, slug=slug)
    assert r.status_code == 200
    rows = r.json()
    assert rows
    for row in rows:
        assert "bank_ref" not in row
        assert "date_of_birth" not in row
        assert "personal_email" not in row
        assert "first_name" in row
        assert "status" in row


def test_mid_level_manager_excludes_superiors(synced, provision):
    tenant, owner = _setup(provision, "hrmss8")
    slug = "hrmss8"
    a = _make_employee(owner, slug, "A")
    b = _make_employee(owner, slug, "B", manager_id=a["id"])
    user_c, token_c = _add_user(tenant, "c@hrmss8.test", [])
    c = _make_employee(owner, slug, "C", manager_id=b["id"], user_id=user_c.id)
    d = _make_employee(owner, slug, "D", manager_id=c["id"])

    r = _get("/api/hr/me/reports", token_c, slug=slug)
    assert r.status_code == 200
    ids = {e["id"] for e in r.json()}
    assert ids == {d["id"]}
    assert a["id"] not in ids
    assert b["id"] not in ids


def test_peer_appears_but_own_reports_empty(synced, provision):
    tenant, owner = _setup(provision, "hrmss2")
    slug = "hrmss2"
    user_a, token_a = _add_user(tenant, "a@hrmss2.test", [])
    a = _make_employee(owner, slug, "A", user_id=user_a.id)
    b = _make_employee(owner, slug, "B", manager_id=a["id"])
    user_e, token_e = _add_user(tenant, "e@hrmss2.test", [])
    e = _make_employee(owner, slug, "E", manager_id=a["id"], user_id=user_e.id)

    r = _get("/api/hr/me/reports", token_a, slug=slug)
    ids = {emp["id"] for emp in r.json()}
    assert e["id"] in ids
    assert b["id"] in ids

    r_e = _get("/api/hr/me/reports", token_e, slug=slug)
    assert r_e.status_code == 200
    assert r_e.json() == []


def test_cycle_terminates(synced, provision):
    tenant, owner = _setup(provision, "hrmss3")
    slug = "hrmss3"
    user_x, token_x = _add_user(tenant, "x@hrmss3.test", [])
    x = _make_employee(owner, slug, "X", user_id=user_x.id)
    y = _make_employee(owner, slug, "Y", manager_id=x["id"])
    # Close the cycle: X.manager_id = Y.
    r_patch = _patch(f"/api/hr/employees/{x['id']}", owner, {"manager_id": y["id"]}, slug=slug)
    assert r_patch.status_code == 200

    r = _get("/api/hr/me/reports", token_x, slug=slug)
    assert r.status_code == 200
    ids = {e["id"] for e in r.json()}
    assert ids == {y["id"]}


def test_reports_leave_scoped_to_subtree(synced, provision):
    tenant, owner = _setup(provision, "hrmss4")
    slug = "hrmss4"
    user_a, token_a = _add_user(tenant, "a@hrmss4.test", [])
    a = _make_employee(owner, slug, "A", user_id=user_a.id)
    b = _make_employee(owner, slug, "B", manager_id=a["id"])
    user_c, token_c = _add_user(tenant, "c@hrmss4.test", [])
    _make_employee(owner, slug, "C", manager_id=a["id"], user_id=user_c.id)

    lt = _post("/api/hr/leave-types", owner, {"code": "ANN", "name": "Annual"}, slug=slug)
    assert lt.status_code == 201, lt.content

    leave = _post(
        "/api/hr/leave",
        owner,
        {
            "leave_type_code": "ANN",
            "start_date": "2026-02-01",
            "end_date": "2026-02-02",
            "employee_id": b["id"],
        },
        slug=slug,
    )
    assert leave.status_code == 201, leave.content

    r_a = _get("/api/hr/me/reports/leave", token_a, slug=slug)
    assert r_a.status_code == 200
    a_employee_ids = {req["employee_id"] for req in r_a.json()}
    assert b["id"] in a_employee_ids

    r_c = _get("/api/hr/me/reports/leave", token_c, slug=slug)
    assert r_c.status_code == 200
    c_employee_ids = {req["employee_id"] for req in r_c.json()}
    assert b["id"] not in c_employee_ids


def test_reports_requires_employee_link_404(synced, provision):
    tenant, _ = _setup(provision, "hrmss5")
    _, tok = _add_user(tenant, "u@hrmss5.test", [])
    r = _get("/api/hr/me/reports", tok, slug="hrmss5")
    assert r.status_code == 404

    r2 = _get("/api/hr/me/reports/leave", tok, slug="hrmss5")
    assert r2.status_code == 404


def test_manager_with_no_reports_empty_list(synced, provision):
    tenant, owner = _setup(provision, "hrmss6")
    slug = "hrmss6"
    user_a, token_a = _add_user(tenant, "a@hrmss6.test", [])
    _make_employee(owner, slug, "A", user_id=user_a.id)

    r = _get("/api/hr/me/reports", token_a, slug=slug)
    assert r.status_code == 200
    assert r.json() == []

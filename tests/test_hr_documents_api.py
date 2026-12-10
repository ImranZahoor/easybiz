from datetime import date, timedelta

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


def _document_body(**over):
    body = {
        "kind": "visa",
        "name": "Work visa",
        "issued_date": "2026-01-01",
        "expiry_date": "2026-12-31",
    }
    body.update(over)
    return body


def _mk_employee(owner, no, slug):
    """Create an employee and return its id."""
    return _post("/api/hr/employees", owner, _employee_body(employee_no=no), slug=slug).json()["id"]


def _mk_document(owner, employee_id, slug, **over):
    """Add a document to an employee and return its id."""
    r = _post(
        f"/api/hr/employees/{employee_id}/documents", owner, _document_body(**over), slug=slug
    )
    return r.json()["id"]


def test_add_document_appears_in_list(synced, provision):
    _, owner = _setup(provision, "hrd1")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrd1").json()["id"]
    r = _post(f"/api/hr/employees/{eid}/documents", owner, _document_body(), slug="hrd1")
    assert r.status_code == 201
    body = r.json()
    assert body["kind"] == "visa"
    assert body["name"] == "Work visa"

    listed = _get(f"/api/hr/employees/{eid}/documents", owner, slug="hrd1").json()
    assert any(d["id"] == body["id"] for d in listed)


def test_list_documents_requires_document_read_403(synced, provision):
    tenant, owner = _setup(provision, "hrd3")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrd3").json()["id"]
    _, tok = _add_user(tenant, "u@hrd3.test", ["hr_employee"])  # hr.leave.request only
    r = _get(f"/api/hr/employees/{eid}/documents", tok, slug="hrd3")
    assert r.status_code == 403


def test_patch_document_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrd4")
    e1 = _mk_employee(owner, "A-1", "hrd4")
    e2 = _mk_employee(owner, "A-2", "hrd4")
    did = _mk_document(owner, e1, "hrd4")

    r = _patch(
        f"/api/hr/employees/{e2}/documents/{did}", owner, {"name": "Changed"}, slug="hrd4"
    )
    assert r.status_code == 404
    unchanged = _get(f"/api/hr/employees/{e1}/documents", owner, slug="hrd4").json()
    assert unchanged[0]["name"] == "Work visa"  # untouched


def test_delete_document_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrd5")
    e1 = _mk_employee(owner, "A-1", "hrd5")
    e2 = _mk_employee(owner, "A-2", "hrd5")
    did = _mk_document(owner, e1, "hrd5")

    r = _delete(f"/api/hr/employees/{e2}/documents/{did}", owner, slug="hrd5")
    assert r.status_code == 404
    still_there = _get(f"/api/hr/employees/{e1}/documents", owner, slug="hrd5").json()
    assert any(d["id"] == did for d in still_there)  # not deleted


def test_delete_document(synced, provision):
    _, owner = _setup(provision, "hrd6")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrd6").json()["id"]
    did = _mk_document(owner, eid, "hrd6")
    r = _delete(f"/api/hr/employees/{eid}/documents/{did}", owner, slug="hrd6")
    assert r.status_code == 204
    listed = _get(f"/api/hr/employees/{eid}/documents", owner, slug="hrd6").json()
    assert all(d["id"] != did for d in listed)


def test_expiring_documents_window(synced, provision):
    _, owner = _setup(provision, "hrd7")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrd7").json()["id"]

    today = date.today()
    in_10 = (today + timedelta(days=10)).isoformat()
    in_90 = (today + timedelta(days=90)).isoformat()
    expired_10_ago = (today - timedelta(days=10)).isoformat()

    d_in10 = _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="in10", expiry_date=in_10), slug="hrd7",
    ).json()["id"]
    _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="in90", expiry_date=in_90), slug="hrd7",
    )
    _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="null-expiry", expiry_date=None), slug="hrd7",
    )
    _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="expired", expiry_date=expired_10_ago), slug="hrd7",
    )

    r = _get("/api/hr/documents/expiring?within_days=30", owner, slug="hrd7")
    assert r.status_code == 200
    ids = [d["id"] for d in r.json()]
    assert ids == [d_in10]


def test_expiring_documents_default_window(synced, provision):
    _, owner = _setup(provision, "hrd8")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrd8").json()["id"]

    today = date.today()
    in_20 = (today + timedelta(days=20)).isoformat()
    in_40 = (today + timedelta(days=40)).isoformat()

    d_in20 = _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="in20", expiry_date=in_20), slug="hrd8",
    ).json()["id"]
    _post(
        f"/api/hr/employees/{eid}/documents", owner,
        _document_body(name="in40", expiry_date=in_40), slug="hrd8",
    )

    r = _get("/api/hr/documents/expiring", owner, slug="hrd8")
    assert r.status_code == 200
    ids = [d["id"] for d in r.json()]
    assert ids == [d_in20]

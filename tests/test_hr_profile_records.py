from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Education, Experience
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


def _education_body(**over):
    body = {
        "institution": "MIT",
        "degree": "BSc",
        "field_of_study": "Computer Science",
        "start_date": "2010-09-01",
        "end_date": "2014-06-01",
        "grade": "A",
        "notes": "Dean's list",
    }
    body.update(over)
    return body


def _mk_employee(owner, no, slug):
    """Create an employee and return its id."""
    return _post("/api/hr/employees", owner, _employee_body(employee_no=no), slug=slug).json()["id"]


def _experience_body(**over):
    body = {
        "employer": "Acme Corp",
        "title": "Engineer",
        "start_date": "2014-07-01",
        "end_date": "2018-01-01",
        "location": "Remote",
        "description": "Backend systems",
    }
    body.update(over)
    return body


# --- Education -----------------------------------------------------------------


def test_add_education_appears_in_list(synced, provision):
    _, owner = _setup(provision, "hrp1")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp1").json()["id"]
    r = _post(f"/api/hr/employees/{eid}/education", owner, _education_body(), slug="hrp1")
    assert r.status_code == 201
    body = r.json()
    assert body["institution"] == "MIT"
    assert body["degree"] == "BSc"

    listed = _get(f"/api/hr/employees/{eid}/education", owner, slug="hrp1").json()
    assert any(e["id"] == body["id"] for e in listed)


def test_patch_education(synced, provision):
    _, owner = _setup(provision, "hrp2")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp2").json()["id"]
    edu_id = _post(
        f"/api/hr/employees/{eid}/education", owner, _education_body(), slug="hrp2"
    ).json()["id"]
    r = _patch(
        f"/api/hr/employees/{eid}/education/{edu_id}", owner, {"grade": "A+"}, slug="hrp2"
    )
    assert r.status_code == 200
    assert r.json()["grade"] == "A+"
    assert r.json()["institution"] == "MIT"  # untouched


def test_delete_education(synced, provision):
    _, owner = _setup(provision, "hrp3")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp3").json()["id"]
    edu_id = _post(
        f"/api/hr/employees/{eid}/education", owner, _education_body(), slug="hrp3"
    ).json()["id"]
    r = _delete(f"/api/hr/employees/{eid}/education/{edu_id}", owner, slug="hrp3")
    assert r.status_code == 204
    listed = _get(f"/api/hr/employees/{eid}/education", owner, slug="hrp3").json()
    assert all(e["id"] != edu_id for e in listed)


def test_education_read_requires_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrp4")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp4").json()["id"]
    _, tok = _add_user(tenant, "u@hrp4.test", [])
    r = _get(f"/api/hr/employees/{eid}/education", tok, slug="hrp4")
    assert r.status_code == 403


def test_education_write_requires_manage_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrp5")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp5").json()["id"]
    _, tok = _add_user(tenant, "u@hrp5.test", ["hr_manager"])  # read-only role
    r = _post(f"/api/hr/employees/{eid}/education", tok, _education_body(), slug="hrp5")
    assert r.status_code == 403


# --- Experience ----------------------------------------------------------------


def test_add_experience_appears_in_list(synced, provision):
    _, owner = _setup(provision, "hrp6")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp6").json()["id"]
    r = _post(f"/api/hr/employees/{eid}/experience", owner, _experience_body(), slug="hrp6")
    assert r.status_code == 201
    body = r.json()
    assert body["employer"] == "Acme Corp"
    assert body["title"] == "Engineer"

    listed = _get(f"/api/hr/employees/{eid}/experience", owner, slug="hrp6").json()
    assert any(e["id"] == body["id"] for e in listed)


def test_patch_experience(synced, provision):
    _, owner = _setup(provision, "hrp7")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp7").json()["id"]
    exp_id = _post(
        f"/api/hr/employees/{eid}/experience", owner, _experience_body(), slug="hrp7"
    ).json()["id"]
    r = _patch(
        f"/api/hr/employees/{eid}/experience/{exp_id}",
        owner,
        {"title": "Senior Engineer"},
        slug="hrp7",
    )
    assert r.status_code == 200
    assert r.json()["title"] == "Senior Engineer"
    assert r.json()["employer"] == "Acme Corp"  # untouched


def test_delete_experience(synced, provision):
    _, owner = _setup(provision, "hrp8")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp8").json()["id"]
    exp_id = _post(
        f"/api/hr/employees/{eid}/experience", owner, _experience_body(), slug="hrp8"
    ).json()["id"]
    r = _delete(f"/api/hr/employees/{eid}/experience/{exp_id}", owner, slug="hrp8")
    assert r.status_code == 204
    listed = _get(f"/api/hr/employees/{eid}/experience", owner, slug="hrp8").json()
    assert all(e["id"] != exp_id for e in listed)


def test_experience_read_requires_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrp9")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp9").json()["id"]
    _, tok = _add_user(tenant, "u@hrp9.test", [])
    r = _get(f"/api/hr/employees/{eid}/experience", tok, slug="hrp9")
    assert r.status_code == 403


def test_experience_write_requires_manage_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrp10")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp10").json()["id"]
    _, tok = _add_user(tenant, "u@hrp10.test", ["hr_manager"])  # read-only role
    r = _post(f"/api/hr/employees/{eid}/experience", tok, _experience_body(), slug="hrp10")
    assert r.status_code == 403


# --- Cross-employee scoping (IDOR) -----------------------------------------------


def test_patch_education_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrp12")
    e1 = _mk_employee(owner, "A-1", "hrp12")
    e2 = _mk_employee(owner, "A-2", "hrp12")
    edu_id = _post(
        f"/api/hr/employees/{e1}/education", owner, _education_body(), slug="hrp12"
    ).json()["id"]

    # edu belongs to e1; naming e2 in the path must not reach it
    r = _patch(
        f"/api/hr/employees/{e2}/education/{edu_id}", owner, {"grade": "F"}, slug="hrp12"
    )
    assert r.status_code == 404
    unchanged = _get(f"/api/hr/employees/{e1}/education", owner, slug="hrp12").json()
    assert unchanged[0]["grade"] == "A"  # untouched


def test_delete_education_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrp13")
    e1 = _mk_employee(owner, "A-1", "hrp13")
    e2 = _mk_employee(owner, "A-2", "hrp13")
    edu_id = _post(
        f"/api/hr/employees/{e1}/education", owner, _education_body(), slug="hrp13"
    ).json()["id"]

    r = _delete(f"/api/hr/employees/{e2}/education/{edu_id}", owner, slug="hrp13")
    assert r.status_code == 404
    still_there = _get(f"/api/hr/employees/{e1}/education", owner, slug="hrp13").json()
    assert any(e["id"] == edu_id for e in still_there)  # not deleted


def test_patch_experience_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrp14")
    e1 = _mk_employee(owner, "A-1", "hrp14")
    e2 = _mk_employee(owner, "A-2", "hrp14")
    exp_id = _post(
        f"/api/hr/employees/{e1}/experience", owner, _experience_body(), slug="hrp14"
    ).json()["id"]

    r = _patch(
        f"/api/hr/employees/{e2}/experience/{exp_id}", owner, {"title": "Hacked"}, slug="hrp14"
    )
    assert r.status_code == 404
    unchanged = _get(f"/api/hr/employees/{e1}/experience", owner, slug="hrp14").json()
    assert unchanged[0]["title"] == "Engineer"  # untouched


def test_delete_experience_wrong_employee_404(synced, provision):
    _, owner = _setup(provision, "hrp15")
    e1 = _mk_employee(owner, "A-1", "hrp15")
    e2 = _mk_employee(owner, "A-2", "hrp15")
    exp_id = _post(
        f"/api/hr/employees/{e1}/experience", owner, _experience_body(), slug="hrp15"
    ).json()["id"]

    r = _delete(f"/api/hr/employees/{e2}/experience/{exp_id}", owner, slug="hrp15")
    assert r.status_code == 404
    still_there = _get(f"/api/hr/employees/{e1}/experience", owner, slug="hrp15").json()
    assert any(e["id"] == exp_id for e in still_there)  # not deleted


# --- Cascade ---------------------------------------------------------------------


def test_deleting_employee_cascades_education_and_experience(synced, provision):
    tenant, owner = _setup(provision, "hrp11")
    eid = _post("/api/hr/employees", owner, _employee_body(), slug="hrp11").json()["id"]
    _post(f"/api/hr/employees/{eid}/education", owner, _education_body(), slug="hrp11")
    _post(f"/api/hr/employees/{eid}/experience", owner, _experience_body(), slug="hrp11")

    with tenant_context(tenant):
        assert Education.objects.filter(employee_id=eid).count() == 1
        assert Experience.objects.filter(employee_id=eid).count() == 1
        from easybiz.modules.hr.models import Employee

        Employee.objects.get(id=eid).delete()
        assert Education.objects.filter(employee_id=eid).count() == 0
        assert Experience.objects.filter(employee_id=eid).count() == 0

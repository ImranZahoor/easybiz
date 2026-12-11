from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.modules.hr.types import CaseOut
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


def _case_body(employee_id, **over):
    body = {
        "employee_id": employee_id,
        "kind": "grievance",
        "subject": "Noise complaint",
        "notes": "Confidential details here.",
    }
    body.update(over)
    return body


def _mk_employee(owner, slug, **over):
    return _post("/api/hr/employees", owner, _employee_body(**over), slug=slug).json()["id"]


def test_open_case_201(synced, provision):
    _, owner = _setup(provision, "hrc1")
    eid = _mk_employee(owner, "hrc1")
    r = _post("/api/hr/cases", owner, _case_body(eid), slug="hrc1")
    assert r.status_code == 201
    body = r.json()
    assert body["subject"] == "Noise complaint"
    assert body["status"] == "open"
    # owner holds both hr.case.manage and hr.case.read -> notes visible
    assert body["notes"] == "Confidential details here."


def test_list_cases_requires_case_read_with_notes(synced, provision):
    _, owner = _setup(provision, "hrc2")
    eid = _mk_employee(owner, "hrc2")
    _post("/api/hr/cases", owner, _case_body(eid), slug="hrc2")
    listed = _get(f"/api/hr/cases?employee_id={eid}", owner, slug="hrc2").json()
    assert len(listed) == 1
    assert listed[0]["notes"] == "Confidential details here."


def test_list_cases_without_case_read_403(synced, provision):
    tenant, owner = _setup(provision, "hrc3")
    eid = _mk_employee(owner, "hrc3")
    _post("/api/hr/cases", owner, _case_body(eid), slug="hrc3")
    _, tok = _add_user(tenant, "u@hrc3.test", ["hr_employee"])
    r = _get("/api/hr/cases", tok, slug="hrc3")
    assert r.status_code == 403


def test_patch_case_updates_subject_and_notes(synced, provision):
    _, owner = _setup(provision, "hrc4")
    eid = _mk_employee(owner, "hrc4")
    cid = _post("/api/hr/cases", owner, _case_body(eid), slug="hrc4").json()["id"]
    r = _patch(
        f"/api/hr/cases/{cid}",
        owner,
        {"subject": "Updated subject", "notes": "Updated notes."},
        slug="hrc4",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["subject"] == "Updated subject"
    assert body["notes"] == "Updated notes."


def test_close_case_sets_status_and_closed_at(synced, provision):
    _, owner = _setup(provision, "hrc5")
    eid = _mk_employee(owner, "hrc5")
    cid = _post("/api/hr/cases", owner, _case_body(eid), slug="hrc5").json()["id"]
    r = _post(f"/api/hr/cases/{cid}/close", owner, {}, slug="hrc5")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "closed"
    assert body["closed_at"] is not None


def test_patch_case_status_keeps_closed_at_consistent(synced, provision):
    _, owner = _setup(provision, "hrc7")
    eid = _mk_employee(owner, "hrc7")
    cid = _post("/api/hr/cases", owner, _case_body(eid), slug="hrc7").json()["id"]

    closed = _patch(f"/api/hr/cases/{cid}", owner, {"status": "closed"}, slug="hrc7").json()
    assert closed["status"] == "closed"
    assert closed["closed_at"] is not None

    reopened = _patch(f"/api/hr/cases/{cid}", owner, {"status": "open"}, slug="hrc7").json()
    assert reopened["status"] == "open"
    assert reopened["closed_at"] is None


def test_manage_only_caller_create_response_omits_notes(synced, provision):
    """A caller with hr.case.manage but NOT hr.case.read must never receive `notes`."""
    tenant, owner = _setup(provision, "hrc6")
    eid = _mk_employee(owner, "hrc6")
    with tenant_context(tenant):
        role = iam.create_role(tenant, "case_manage_only", ["hr.case.manage"])
    _, tok = _add_user(tenant, "u@hrc6.test", [role.name])

    r = _post("/api/hr/cases", tok, _case_body(eid), slug="hrc6")
    assert r.status_code == 201
    assert r.json()["notes"] == ""

    # the manage-only caller also can't list/read cases at all (no hr.case.read)
    r_list = _get("/api/hr/cases", tok, slug="hrc6")
    assert r_list.status_code == 403


def test_case_out_of_omits_notes_when_include_notes_false():
    """Direct unit check: CaseOut.of never emits notes without include_notes=True."""

    class _FakeCase:
        id = "00000000-0000-0000-0000-000000000001"
        employee_id = "00000000-0000-0000-0000-000000000002"
        kind = "grievance"
        subject = "s"
        notes = "secret"
        status = "open"
        opened_by = None

        class _Dt:
            @staticmethod
            def isoformat():
                return "2026-01-01T00:00:00"

        created_at = _Dt()
        closed_at = None

    out = CaseOut.of(_FakeCase(), include_notes=False)
    assert out.notes == ""
    out_with = CaseOut.of(_FakeCase(), include_notes=True)
    assert out_with.notes == "secret"

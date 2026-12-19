from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from tests.test_timesheets_projects_api import _delete, _get, _patch, _post


def _act_via_workflow(entry_id, approver_tok, slug, decision, reason=""):
    """Approve/reject a submitted entry through the workflow engine (old endpoints removed)."""
    tasks = Client().get(
        "/api/core/workflow/my-tasks?request_type=timesheets.entry",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {approver_tok}",
    ).json()
    task = next(t for t in tasks if t["entity_id"] == entry_id)
    return Client().post(
        f"/api/core/workflow/tasks/{task['id']}/act",
        data={"decision": decision, "comment": reason},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {approver_tok}",
    )


def _reject_via_workflow(entry_id, approver_tok, slug, reason):
    return _act_via_workflow(entry_id, approver_tok, slug, "reject", reason)


def _setup(provision, slug):
    """Provision a timesheets tenant; return (tenant, owner_token)."""
    tenant = provision(slug=slug, modules=("timesheets",))
    owner = (
        Client()
        .post(
            "/api/auth/login",
            data={"email": f"owner@{slug}.test", "password": "change-me-now"},
            content_type="application/json",
            HTTP_HOST=f"{slug}.localhost",
        )
        .json()["access_token"]
    )
    return tenant, owner


def _add_user(tenant, email, roles):
    """Create a tenant member with the given roles; return (user, token)."""
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
    return u, encode_tenant_token(u.id, tenant.schema_name)


def _project(owner_token, slug, code="PRJ"):
    return _post(
        "/api/timesheets/projects", owner_token, {"code": code, "name": code}, slug=slug
    ).json()["id"]


def test_create_entry_requires_existing_project(synced, provision):
    tenant, owner = _setup(provision, "tse1")
    _, tok = _add_user(tenant, "u@tse1.test", ["timesheet_user"])
    r = _post(
        "/api/timesheets/entries",
        tok,
        {
            "project_id": "00000000-0000-0000-0000-000000000000",
            "work_date": "2026-11-03",
            "hours": "8.0",
        },
        slug="tse1",
    )
    assert r.status_code == 404


def test_create_entry_hours_bounds(synced, provision):
    tenant, owner = _setup(provision, "tse2")
    pid = _project(owner, "tse2")
    _, tok = _add_user(tenant, "u@tse2.test", ["timesheet_user"])
    for bad in ("0.0", "25.0"):
        r = _post(
            "/api/timesheets/entries",
            tok,
            {"project_id": pid, "work_date": "2026-11-03", "hours": bad},
            slug="tse2",
        )
        assert r.status_code == 422, bad
    ok = _post(
        "/api/timesheets/entries",
        tok,
        {"project_id": pid, "work_date": "2026-11-03", "hours": "8.0"},
        slug="tse2",
    )
    assert ok.status_code == 201 and ok.json()["status"] == "draft"


def test_visibility_own_vs_all(synced, provision):
    tenant, owner = _setup(provision, "tse3")
    pid = _project(owner, "tse3")
    ua, tok_a = _add_user(tenant, "a@tse3.test", ["timesheet_user"])
    ub, tok_b = _add_user(tenant, "b@tse3.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "app@tse3.test", ["timesheet_approver"])
    body = {"project_id": pid, "work_date": "2026-11-03", "hours": "8.0"}
    _post("/api/timesheets/entries", tok_a, body, slug="tse3")
    _post("/api/timesheets/entries", tok_b, body, slug="tse3")

    assert len(_get("/api/timesheets/entries", tok_a, slug="tse3").json()) == 1  # own only
    assert len(_get("/api/timesheets/entries", tok_app, slug="tse3").json()) == 2  # approver: all
    filtered = _get(f"/api/timesheets/entries?user_id={ua.id}", tok_app, slug="tse3").json()
    assert len(filtered) == 1 and filtered[0]["user_id"] == str(ua.id)
    # a reader cannot peek at another user's entries via the filter
    assert len(_get(f"/api/timesheets/entries?user_id={ub.id}", tok_a, slug="tse3").json()) == 1


def test_date_range_filter(synced, provision):
    tenant, owner = _setup(provision, "tse5")
    pid = _project(owner, "tse5")
    _, tok = _add_user(tenant, "a@tse5.test", ["timesheet_user"])
    for work_date in ("2026-10-05", "2026-10-12", "2026-10-19"):
        _post(
            "/api/timesheets/entries",
            tok,
            {"project_id": pid, "work_date": work_date, "hours": "8.0"},
            slug="tse5",
        )

    in_range = _get(
        "/api/timesheets/entries?from=2026-10-12&to=2026-10-18", tok, slug="tse5"
    ).json()
    assert [e["work_date"] for e in in_range] == ["2026-10-12"]

    unranged = _get("/api/timesheets/entries", tok, slug="tse5").json()
    assert len(unranged) == 3


def test_submit_rules(synced, provision):
    tenant, owner = _setup(provision, "tse4")
    pid = _project(owner, "tse4")
    _, tok_a = _add_user(tenant, "a@tse4.test", ["timesheet_user"])
    _, tok_b = _add_user(tenant, "b@tse4.test", ["timesheet_user"])
    eid = _post(
        "/api/timesheets/entries",
        tok_a,
        {"project_id": pid, "work_date": "2026-11-03", "hours": "8.0"},
        slug="tse4",
    ).json()["id"]
    # another user cannot submit it
    assert _post(f"/api/timesheets/entries/{eid}/submit", tok_b, {}, slug="tse4").status_code == 404
    # owner-author submits: draft -> submitted
    assert (
        _post(f"/api/timesheets/entries/{eid}/submit", tok_a, {}, slug="tse4").json()["status"]
        == "submitted"
    )
    # re-submitting a submitted entry -> 409
    assert _post(f"/api/timesheets/entries/{eid}/submit", tok_a, {}, slug="tse4").status_code == 409


def _create_entry(pid, tok, slug, work_date="2026-11-03", hours="8.0"):
    return _post(
        "/api/timesheets/entries",
        tok,
        {"project_id": pid, "work_date": work_date, "hours": hours},
        slug=slug,
    ).json()["id"]


def test_update_entry_own_draft(synced, provision):
    tenant, owner = _setup(provision, "tse6")
    pid = _project(owner, "tse6")
    _, tok = _add_user(tenant, "a@tse6.test", ["timesheet_user"])
    eid = _create_entry(pid, tok, "tse6")
    r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "4.5", "note": "updated"}, slug="tse6")
    assert r.status_code == 200
    body = r.json()
    assert body["hours"] == "4.5" and body["note"] == "updated" and body["status"] == "draft"


def test_update_entry_hours_only_preserves_note(synced, provision):
    tenant, owner = _setup(provision, "tse6b")
    pid = _project(owner, "tse6b")
    _, tok = _add_user(tenant, "a@tse6b.test", ["timesheet_user"])
    eid = _create_entry(pid, tok, "tse6b")
    _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "4.5", "note": "keep me"}, slug="tse6b")
    # a later hours-only PATCH (the grid's inline cell edit) must not wipe the note
    r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "5.0"}, slug="tse6b")
    assert r.status_code == 200
    assert r.json()["hours"] == "5.0" and r.json()["note"] == "keep me"


def test_update_entry_own_rejected_stays_rejected(synced, provision):
    tenant, owner = _setup(provision, "tse7")
    pid = _project(owner, "tse7")
    _, tok = _add_user(tenant, "a@tse7.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "app@tse7.test", ["timesheet_approver"])
    eid = _create_entry(pid, tok, "tse7")
    _post(f"/api/timesheets/entries/{eid}/submit", tok, {}, slug="tse7")
    _reject_via_workflow(eid, tok_app, "tse7", "wrong project")
    r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "3.0", "note": "fixed"}, slug="tse7")
    assert r.status_code == 200
    body = r.json()
    assert body["hours"] == "3.0" and body["note"] == "fixed" and body["status"] == "rejected"


def test_update_entry_not_own_404(synced, provision):
    tenant, owner = _setup(provision, "tse8")
    pid = _project(owner, "tse8")
    _, tok_a = _add_user(tenant, "a@tse8.test", ["timesheet_user"])
    _, tok_b = _add_user(tenant, "b@tse8.test", ["timesheet_user"])
    eid = _create_entry(pid, tok_a, "tse8")
    r = _patch(f"/api/timesheets/entries/{eid}", tok_b, {"hours": "1.0"}, slug="tse8")
    assert r.status_code == 404
    unchanged = _get("/api/timesheets/entries", tok_a, slug="tse8").json()[0]
    assert unchanged["hours"] == "8.00"


def test_update_entry_wrong_status_409(synced, provision):
    tenant, owner = _setup(provision, "tse9")
    pid = _project(owner, "tse9")
    _, tok = _add_user(tenant, "a@tse9.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "app@tse9.test", ["timesheet_approver"])
    eid = _create_entry(pid, tok, "tse9")
    _post(f"/api/timesheets/entries/{eid}/submit", tok, {}, slug="tse9")
    r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "1.0"}, slug="tse9")
    assert r.status_code == 409
    _act_via_workflow(eid, tok_app, "tse9", "approve")
    r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "1.0"}, slug="tse9")
    assert r.status_code == 409
    unchanged = _get("/api/timesheets/entries", tok, slug="tse9").json()[0]
    assert unchanged["hours"] == "8.00"


def test_update_entry_hours_bounds_422(synced, provision):
    tenant, owner = _setup(provision, "tse10")
    pid = _project(owner, "tse10")
    _, tok = _add_user(tenant, "a@tse10.test", ["timesheet_user"])
    eid = _create_entry(pid, tok, "tse10")
    for bad in ("0.0", "25.0"):
        r = _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": bad}, slug="tse10")
        assert r.status_code == 422, bad
    unchanged = _get("/api/timesheets/entries", tok, slug="tse10").json()[0]
    assert unchanged["hours"] == "8.00"


def test_delete_entry_own_draft_204(synced, provision):
    tenant, owner = _setup(provision, "tse11")
    pid = _project(owner, "tse11")
    _, tok = _add_user(tenant, "a@tse11.test", ["timesheet_user"])
    eid = _create_entry(pid, tok, "tse11")
    r = _delete(f"/api/timesheets/entries/{eid}", tok, slug="tse11")
    assert r.status_code == 204
    assert _get("/api/timesheets/entries", tok, slug="tse11").json() == []


def test_delete_entry_not_own_404(synced, provision):
    tenant, owner = _setup(provision, "tse12")
    pid = _project(owner, "tse12")
    _, tok_a = _add_user(tenant, "a@tse12.test", ["timesheet_user"])
    _, tok_b = _add_user(tenant, "b@tse12.test", ["timesheet_user"])
    eid = _create_entry(pid, tok_a, "tse12")
    r = _delete(f"/api/timesheets/entries/{eid}", tok_b, slug="tse12")
    assert r.status_code == 404
    assert len(_get("/api/timesheets/entries", tok_a, slug="tse12").json()) == 1


def test_delete_entry_wrong_status_409(synced, provision):
    tenant, owner = _setup(provision, "tse13")
    pid = _project(owner, "tse13")
    _, tok = _add_user(tenant, "a@tse13.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "app@tse13.test", ["timesheet_approver"])

    submitted = _create_entry(pid, tok, "tse13", work_date="2026-11-03")
    _post(f"/api/timesheets/entries/{submitted}/submit", tok, {}, slug="tse13")
    assert _delete(f"/api/timesheets/entries/{submitted}", tok, slug="tse13").status_code == 409

    approved = _create_entry(pid, tok, "tse13", work_date="2026-11-04")
    _post(f"/api/timesheets/entries/{approved}/submit", tok, {}, slug="tse13")
    _act_via_workflow(approved, tok_app, "tse13", "approve")
    assert _delete(f"/api/timesheets/entries/{approved}", tok, slug="tse13").status_code == 409

    rejected = _create_entry(pid, tok, "tse13", work_date="2026-11-05")
    _post(f"/api/timesheets/entries/{rejected}/submit", tok, {}, slug="tse13")
    _reject_via_workflow(rejected, tok_app, "tse13", "no")
    assert _delete(f"/api/timesheets/entries/{rejected}", tok, slug="tse13").status_code == 409

    assert len(_get("/api/timesheets/entries", tok, slug="tse13").json()) == 3

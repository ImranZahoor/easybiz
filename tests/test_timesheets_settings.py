import uuid

from django_tenants.utils import tenant_context

from easybiz.core.settings import service as settings_service
from tests.test_timesheets_entries_api import _add_user, _project, _setup
from tests.test_timesheets_projects_api import _patch, _post
from tests.test_timesheets_review_api import _submitted_entry


def _create(tok, pid, slug, hours):
    return _post(
        "/api/timesheets/entries",
        tok,
        {"project_id": pid, "work_date": "2026-11-03", "hours": hours},
        slug=slug,
    )


def test_defaults_allow_24_hours_and_reject_24_01(synced, provision):
    tenant, owner = _setup(provision, "tss1")
    pid = _project(owner, "tss1")
    _, tok = _add_user(tenant, "u@tss1.test", ["timesheet_user"])

    assert _create(tok, pid, "tss1", "24.00").status_code == 201
    assert _create(tok, pid, "tss1", "24.01").status_code == 422


def test_default_reject_allows_blank_note(synced, provision):
    tenant, owner = _setup(provision, "tss2")
    pid = _project(owner, "tss2")
    _, author = _add_user(tenant, "a@tss2.test", ["timesheet_user"])
    _, appr = _add_user(tenant, "app@tss2.test", ["timesheet_approver"])
    eid = _submitted_entry(pid, "tss2", author)

    r = _post(f"/api/timesheets/entries/{eid}/reject", appr, {}, slug="tss2")
    assert r.status_code == 200 and r.json()["status"] == "rejected"


def test_lowered_max_hours_caps_entry_creation(synced, provision):
    tenant, owner = _setup(provision, "tss3")
    pid = _project(owner, "tss3")
    _, tok = _add_user(tenant, "u@tss3.test", ["timesheet_user"])
    with tenant_context(tenant):
        settings_service.put_settings("timesheets", {"max_hours_per_entry": 8}, uuid.uuid4())

    assert _create(tok, pid, "tss3", "9.00").status_code == 422
    assert _create(tok, pid, "tss3", "8.00").status_code == 201


def test_lowered_max_hours_also_caps_entry_editing(synced, provision):
    tenant, owner = _setup(provision, "tss3e")
    pid = _project(owner, "tss3e")
    _, tok = _add_user(tenant, "u@tss3e.test", ["timesheet_user"])
    with tenant_context(tenant):
        settings_service.put_settings("timesheets", {"max_hours_per_entry": 8}, uuid.uuid4())

    eid = _create(tok, pid, "tss3e", "8.00").json()["id"]
    # editing can't sneak past the same cap that create enforces
    assert _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "9.00"}, slug="tss3e").status_code == 422
    assert _patch(f"/api/timesheets/entries/{eid}", tok, {"hours": "7.50"}, slug="tss3e").status_code == 200


def test_require_reject_reason_blocks_blank_note(synced, provision):
    tenant, owner = _setup(provision, "tss4")
    pid = _project(owner, "tss4")
    _, author = _add_user(tenant, "a@tss4.test", ["timesheet_user"])
    _, appr = _add_user(tenant, "app@tss4.test", ["timesheet_approver"])
    with tenant_context(tenant):
        settings_service.put_settings("timesheets", {"require_reject_reason": True}, uuid.uuid4())

    eid = _submitted_entry(pid, "tss4", author)
    blank = _post(f"/api/timesheets/entries/{eid}/reject", appr, {}, slug="tss4")
    assert blank.status_code == 422

    noted = _post(f"/api/timesheets/entries/{eid}/reject", appr, {"reason": "late"}, slug="tss4")
    assert noted.status_code == 200 and noted.json()["status"] == "rejected"

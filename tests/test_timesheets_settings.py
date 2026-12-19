import uuid

from django_tenants.utils import tenant_context

from easybiz.core.settings import service as settings_service
from tests.test_timesheets_entries_api import _add_user, _project, _setup
from tests.test_timesheets_projects_api import _patch, _post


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



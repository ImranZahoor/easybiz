import uuid

from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django_tenants.utils import tenant_context

from easybiz.core.audit.models import AuditLog
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.modules.timesheets.models import Entry, Project
from tests.test_timesheets_entries_api import _add_user, _project, _setup
from tests.test_timesheets_projects_api import _get, _post


def _entry(tok, slug, pid, hours="8.0", day="2026-11-03"):
    return _post(
        "/api/timesheets/entries",
        tok,
        {"project_id": pid, "work_date": day, "hours": hours},
        slug=slug,
    ).json()["id"]

# The generic event-engine properties the spec lists under this file — undeclared-publish
# rejection, inbox idempotency, parked-then-replayed, retry-then-dead — are proven against the
# `demo` module in tests/test_events_*.py (M5); they exercise the same engine code path and are
# not re-skinned here. This file proves the Timesheets-specific flow and wiring.


def _me(token, slug):
    return (
        Client()
        .get("/api/auth/me", HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")
        .json()
    )


def test_full_submit_approve_flow(synced, provision):
    tenant, owner = _setup(provision, "tsflow")
    pid = _project(owner, "tsflow")
    _, author = _add_user(tenant, "author@tsflow.test", ["timesheet_user"])
    _, approver = _add_user(tenant, "approver@tsflow.test", ["timesheet_approver"])

    eid = _post(
        "/api/timesheets/entries",
        author,
        {"project_id": pid, "work_date": "2026-11-03", "hours": "7.50"},
        slug="tsflow",
    ).json()["id"]
    assert (
        _post(f"/api/timesheets/entries/{eid}/submit", author, {}, slug="tsflow").json()["status"]
        == "submitted"
    )
    # approval now runs through the workflow engine: the approver acts on their task
    from django.test import Client

    tasks = Client().get(
        "/api/core/workflow/my-tasks?request_type=timesheets.entry",
        HTTP_HOST="tsflow.localhost",
        HTTP_AUTHORIZATION=f"Bearer {approver}",
    ).json()
    task = next(t for t in tasks if t["entity_id"] == eid)
    acted = Client().post(
        f"/api/core/workflow/tasks/{task['id']}/act",
        data={"decision": "approve"},
        content_type="application/json",
        HTTP_HOST="tsflow.localhost",
        HTTP_AUTHORIZATION=f"Bearer {approver}",
    )
    assert acted.status_code == 200 and acted.json()["status"] == "approved"

    with tenant_context(tenant):
        assert AuditLog.objects.filter(action="timesheets.entry.approved", entity_id=eid).exists()
        ev = OutboxEvent.objects.filter(name="timesheets.entry.approved").first()
        assert ev is not None and ev.payload["entry_id"] == eid and ev.payload["hours"] == "7.50"


def test_entries_embed_user_and_project_refs(synced, provision):
    tenant, owner = _setup(provision, "tsrefs")
    p_alpha = _project(owner, "tsrefs", code="ALPHA")
    p_beta = _project(owner, "tsrefs", code="BETA")
    ua, tok_a = _add_user(tenant, "ann@tsrefs.test", ["timesheet_user"])
    ub, tok_b = _add_user(tenant, "bob@tsrefs.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "appr@tsrefs.test", ["timesheet_approver"])
    _entry(tok_a, "tsrefs", p_alpha)
    _entry(tok_a, "tsrefs", p_beta)
    _entry(tok_b, "tsrefs", p_alpha)

    entries = _get("/api/timesheets/entries", tok_app, slug="tsrefs").json()
    assert len(entries) == 3
    user_label = {str(ua.id): "ann@tsrefs.test", str(ub.id): "bob@tsrefs.test"}
    project_label = {p_alpha: "ALPHA — ALPHA", p_beta: "BETA — BETA"}
    for e in entries:
        assert e["user"] == {"id": e["user_id"], "label": user_label[e["user_id"]]}
        assert e["project"] == {"id": e["project_id"], "label": project_label[e["project_id"]]}
        # back-compat: legacy scalar ids remain
        assert e["user_id"] and e["project_id"]


def test_entries_list_has_no_n_plus_one(synced, provision):
    tenant, owner = _setup(provision, "tsrefn")
    p_alpha = _project(owner, "tsrefn", code="ALPHA")
    p_beta = _project(owner, "tsrefn", code="BETA")
    _, tok_a = _add_user(tenant, "ann@tsrefn.test", ["timesheet_user"])
    _, tok_b = _add_user(tenant, "bob@tsrefn.test", ["timesheet_user"])
    _, tok_app = _add_user(tenant, "appr@tsrefn.test", ["timesheet_approver"])
    for tok, pid in ((tok_a, p_alpha), (tok_a, p_beta), (tok_b, p_alpha)):
        _entry(tok, "tsrefn", pid)

    def _count():
        with CaptureQueriesContext(connection) as ctx:
            r = _get("/api/timesheets/entries", tok_app, slug="tsrefn")
        rows = len(r.json())
        n = len([q for q in ctx.captured_queries if not q["sql"].startswith("SET ")])
        return rows, n

    _count()  # warm per-request caches (tenant/permission lookups) so we isolate row cost
    rows_3, n_3 = _count()
    assert rows_3 == 3
    # grow the list, then re-measure: the query count must not scale with rows
    for tok, pid in ((tok_b, p_beta), (tok_a, p_alpha), (tok_b, p_beta)):
        _entry(tok, "tsrefn", pid)
    rows_6, n_6 = _count()
    assert rows_6 == 6
    assert n_3 == n_6, f"N+1: {n_3} queries for 3 rows vs {n_6} for 6 rows"


def test_entry_with_unknown_user_degrades_to_id(synced, provision):
    tenant, owner = _setup(provision, "tsrefu")
    p_alpha = _project(owner, "tsrefu", code="ALPHA")
    _, tok_app = _add_user(tenant, "appr@tsrefu.test", ["timesheet_approver"])
    ghost = uuid.uuid4()
    with tenant_context(tenant):
        project = Project.objects.get(id=p_alpha)
        Entry.objects.create(user_id=ghost, project=project, work_date="2026-11-03", hours="4.0")

    entries = _get("/api/timesheets/entries", tok_app, slug="tsrefu").json()
    assert len(entries) == 1
    assert entries[0]["user"] == {"id": str(ghost), "label": str(ghost)}


def test_menu_follows_permissions(synced, provision):
    tenant, _ = _setup(provision, "tsmenu")
    _, author = _add_user(tenant, "author@tsmenu.test", ["timesheet_user"])
    _, approver = _add_user(tenant, "approver@tsmenu.test", ["timesheet_approver"])

    author_labels = {i["label"] for i in _me(author, "tsmenu")["menu"]}
    approver_labels = {i["label"] for i in _me(approver, "tsmenu")["menu"]}
    # The author logs own time (no approve/manage) → Home (always present) + "My time".
    assert author_labels == {"Home", "My time"}
    # The approver adds project management + review → the Review queue and Projects appear.
    assert {"My time", "Review queue", "Projects"} <= approver_labels
    assert "Review queue" not in author_labels


def test_core_menu_item_gated_by_permission(synced, provision):
    tenant, _ = _setup(provision, "tscoremenu")
    with tenant_context(tenant):
        iam.create_role(tenant, "user_reader", ["core.user.read"])
    _, with_perm = _add_user(
        tenant, "withperm@tscoremenu.test", ["user_reader", "timesheet_user"]
    )
    _, without_perm = _add_user(tenant, "without@tscoremenu.test", ["timesheet_user"])

    users_item = {"module": "core", "label": "Users", "route": "/users"}
    with_menu = _me(with_perm, "tscoremenu")["menu"]
    without_menu = _me(without_perm, "tscoremenu")["menu"]

    # Home is always first; the gated core item follows and precedes the module items
    assert with_menu[0] == {"module": "core", "label": "Home", "route": "/"}
    assert with_menu[1] == users_item
    assert [i["module"] for i in with_menu[2:]] == ["timesheets"]
    # without the permission, the core item is absent but the module item remains
    assert users_item not in without_menu
    assert without_menu == [
        {"module": "core", "label": "Home", "route": "/"},
        {"module": "timesheets", "label": "My time", "route": "/timesheets"},
    ]


def test_core_roles_menu_item_gated_by_permission(synced, provision):
    tenant, _ = _setup(provision, "tscoreroles")
    with tenant_context(tenant):
        iam.create_role(tenant, "role_reader", ["core.role.read"])
    _, with_perm = _add_user(
        tenant, "withperm@tscoreroles.test", ["role_reader", "timesheet_user"]
    )
    _, without_perm = _add_user(tenant, "without@tscoreroles.test", ["timesheet_user"])

    roles_item = {"module": "core", "label": "Roles", "route": "/roles"}
    with_menu = _me(with_perm, "tscoreroles")["menu"]
    without_menu = _me(without_perm, "tscoreroles")["menu"]

    # Home is always first; the gated core item follows and precedes the module items
    assert with_menu[0] == {"module": "core", "label": "Home", "route": "/"}
    assert with_menu[1] == roles_item
    assert [i["module"] for i in with_menu[2:]] == ["timesheets"]
    # without the permission, the core item is absent but the module item remains
    assert roles_item not in without_menu
    assert without_menu == [
        {"module": "core", "label": "Home", "route": "/"},
        {"module": "timesheets", "label": "My time", "route": "/timesheets"},
    ]


def test_core_policies_menu_item_gated_by_permission(synced, provision):
    tenant, _ = _setup(provision, "tscorepolicy")
    with tenant_context(tenant):
        iam.create_role(tenant, "policy_manager", ["core.policy.manage"])
    _, with_perm = _add_user(
        tenant, "withperm@tscorepolicy.test", ["policy_manager", "timesheet_user"]
    )
    _, without_perm = _add_user(tenant, "without@tscorepolicy.test", ["timesheet_user"])

    policies_item = {"module": "core", "label": "Policies", "route": "/policies"}
    with_menu = _me(with_perm, "tscorepolicy")["menu"]
    without_menu = _me(without_perm, "tscorepolicy")["menu"]

    # Home is always first; the gated core item follows and precedes the module items
    assert with_menu[0] == {"module": "core", "label": "Home", "route": "/"}
    assert with_menu[1] == policies_item
    assert [i["module"] for i in with_menu[2:]] == ["timesheets"]
    # without the permission, the core item is absent but the module item remains
    assert policies_item not in without_menu
    assert without_menu == [
        {"module": "core", "label": "Home", "route": "/"},
        {"module": "timesheets", "label": "My time", "route": "/timesheets"},
    ]


def test_core_apikeys_menu_item_gated_by_permission(synced, provision):
    tenant, _ = _setup(provision, "tscoreapikey")
    with tenant_context(tenant):
        iam.create_role(tenant, "apikey_manager", ["core.apikey.manage"])
    _, with_perm = _add_user(
        tenant, "withperm@tscoreapikey.test", ["apikey_manager", "timesheet_user"]
    )
    _, without_perm = _add_user(tenant, "without@tscoreapikey.test", ["timesheet_user"])

    apikeys_item = {"module": "core", "label": "API keys", "route": "/apikeys"}
    with_menu = _me(with_perm, "tscoreapikey")["menu"]
    without_menu = _me(without_perm, "tscoreapikey")["menu"]

    # Home is always first; the gated core item follows and precedes the module items
    assert with_menu[0] == {"module": "core", "label": "Home", "route": "/"}
    assert with_menu[1] == apikeys_item
    assert [i["module"] for i in with_menu[2:]] == ["timesheets"]
    # without the permission, the core item is absent but the module item remains
    assert apikeys_item not in without_menu
    assert without_menu == [
        {"module": "core", "label": "Home", "route": "/"},
        {"module": "timesheets", "label": "My time", "route": "/timesheets"},
    ]


def test_core_auditlog_menu_item_gated_by_permission(synced, provision):
    tenant, _ = _setup(provision, "tscoreaudit")
    with tenant_context(tenant):
        iam.create_role(tenant, "audit_reader", ["core.audit.read"])
    _, with_perm = _add_user(
        tenant, "withperm@tscoreaudit.test", ["audit_reader", "timesheet_user"]
    )
    _, without_perm = _add_user(tenant, "without@tscoreaudit.test", ["timesheet_user"])

    audit_item = {"module": "core", "label": "Audit log", "route": "/audit-log"}
    with_menu = _me(with_perm, "tscoreaudit")["menu"]
    without_menu = _me(without_perm, "tscoreaudit")["menu"]

    # Home is always first; the gated core item follows and precedes the module items
    assert with_menu[0] == {"module": "core", "label": "Home", "route": "/"}
    assert with_menu[1] == audit_item
    assert [i["module"] for i in with_menu[2:]] == ["timesheets"]
    # without the permission, the core item is absent but the module item remains
    assert audit_item not in without_menu
    assert without_menu == [
        {"module": "core", "label": "Home", "route": "/"},
        {"module": "timesheets", "label": "My time", "route": "/timesheets"},
    ]

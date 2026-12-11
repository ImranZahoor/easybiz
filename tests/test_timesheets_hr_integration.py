import datetime
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.kernel import lifecycle
from easybiz.core.users import service as users
from tests.test_timesheets_projects_api import _get, _post

USER = "55555555-5555-5555-5555-555555555555"


def _setup(provision, slug, modules):
    """Provision a tenant with the given modules; return (tenant, owner_token)."""
    tenant = provision(slug=slug, modules=modules)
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


def _entry_body(pid, work_date="2026-11-03", hours="8.0"):
    return {"project_id": pid, "work_date": work_date, "hours": hours}


def _hire(owner_token, slug, user_id, employee_no):
    return _post(
        "/api/hr/employees",
        owner_token,
        {
            "employee_no": employee_no,
            "first_name": "A",
            "last_name": "B",
            "hire_date": "2026-01-15",
            "user_id": str(user_id),
        },
        slug=slug,
    ).json()


def _terminate(owner_token, slug, employee_id, effective_date="2026-12-10"):
    return _post(
        f"/api/hr/employees/{employee_id}/terminate",
        owner_token,
        {"effective_date": effective_date},
        slug=slug,
    )


def test_non_employee_create_entry_422_when_hr_enabled(synced, provision):
    tenant, owner = _setup(provision, "thi1", ("timesheets", "hr"))
    pid = _project(owner, "thi1")
    _, tok = _add_user(tenant, "u@thi1.test", ["timesheet_user"])
    r = _post("/api/timesheets/entries", tok, _entry_body(pid), slug="thi1")
    assert r.status_code == 422
    assert "not an active employee" in r.json()["detail"]


def test_active_employee_create_entry_ok_when_hr_enabled(synced, provision):
    tenant, owner = _setup(provision, "thi2", ("timesheets", "hr"))
    pid = _project(owner, "thi2")
    u, tok = _add_user(tenant, "u@thi2.test", ["timesheet_user"])
    _hire(owner, "thi2", u.id, "E-100")
    r = _post("/api/timesheets/entries", tok, _entry_body(pid), slug="thi2")
    assert r.status_code == 201
    assert r.json()["status"] == "draft"


def test_terminated_employee_create_entry_422(synced, provision):
    tenant, owner = _setup(provision, "thi3", ("timesheets", "hr"))
    pid = _project(owner, "thi3")
    u, tok = _add_user(tenant, "u@thi3.test", ["timesheet_user"])
    employee = _hire(owner, "thi3", u.id, "E-101")
    _terminate(owner, "thi3", employee["id"], "2026-12-10")
    r = _post("/api/timesheets/entries", tok, _entry_body(pid), slug="thi3")
    assert r.status_code == 422
    assert "not an active employee" in r.json()["detail"]


def test_create_entry_unchanged_when_hr_disabled(synced, provision):
    tenant, owner = _setup(provision, "thi4", ("timesheets",))
    pid = _project(owner, "thi4")
    _, tok = _add_user(tenant, "u@thi4.test", ["timesheet_user"])
    r = _post("/api/timesheets/entries", tok, _entry_body(pid), slug="thi4")
    assert r.status_code == 201
    assert r.json()["status"] == "draft"


def _seed_entries(tenant):
    from easybiz.modules.timesheets.enums import EntryStatus
    from easybiz.modules.timesheets.models import Entry, Project

    with tenant_context(tenant):
        p = Project.objects.create(code="HPRJ2", name="H2")
        mk = lambda work_date, st: Entry.objects.create(  # noqa: E731 - terse local factory
            user_id=USER,
            project=p,
            work_date=work_date,
            hours=Decimal("8.00"),
            status=st,
        )
        return (
            mk(datetime.date(2026, 12, 5), "draft"),  # earlier draft: kept
            mk(datetime.date(2026, 12, 15), "draft"),  # later draft: dropped
            mk(datetime.date(2026, 12, 15), "submitted"),  # later but submitted: kept
            mk(datetime.date(2026, 12, 15), "approved"),  # later but approved: kept
        )


def test_terminated_event_drops_only_later_drafts_idempotently(synced, db_tenant):
    lifecycle.enable_module(db_tenant, "timesheets")
    from easybiz.modules.timesheets.models import Entry

    earlier_draft, later_draft, later_submitted, later_approved = _seed_entries(db_tenant)
    with tenant_context(db_tenant):
        ev = OutboxEvent.objects.create(
            name="hr.employee.terminated",
            producer="hr",
            payload={
                "employee_id": "66666666-6666-6666-6666-666666666666",
                "user_id": USER,
                "effective_date": "2026-12-10",
            },
        )
        events.dispatch_pending()
        assert Entry.objects.filter(id=earlier_draft.id).exists()  # on/before: kept
        assert not Entry.objects.filter(id=later_draft.id).exists()  # after: dropped
        assert Entry.objects.filter(id=later_submitted.id).exists()  # never touches submitted
        assert Entry.objects.filter(id=later_approved.id).exists()  # never touches approved

        # idempotency: a new later draft after a redelivery of the same event must survive
        new_draft = Entry.objects.create(
            user_id=USER,
            project_id=later_submitted.project_id,
            work_date=datetime.date(2026, 12, 20),
            hours=Decimal("4.00"),
            status="draft",
        )
        ev.status = OutboxEvent.PENDING
        ev.next_attempt_at = ev.created_at
        ev.save(update_fields=["status", "next_attempt_at"])
        events.dispatch_pending()
        assert Entry.objects.filter(id=new_draft.id).exists()  # inbox blocked the re-run

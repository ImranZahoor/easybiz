from django_tenants.utils import tenant_context

from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.modules.hr.models import ChecklistTemplate
from tests.test_hr_employees_api import _employee_body
from tests.test_hr_positions_api import _get, _post, _setup


def _setup_no_templates(provision, slug):
    """Provision an hr tenant, then clear the templates seeded on enable, so each test controls its
    own checklist set (the module seeds standard onboarding/offboarding templates — see hr/seed.py)."""
    tenant, owner = _setup(provision, slug)
    with tenant_context(tenant):
        ChecklistTemplate.objects.all().delete()
    return tenant, owner


def _mk_template(owner, slug, trigger="onboarding", labels=("Collect ID", "Order laptop")):
    """Create an active checklist template of `trigger` with ordered items; return its id."""
    tid = _post(
        "/api/hr/checklist-templates", owner, {"name": trigger, "trigger": trigger}, slug=slug
    ).json()["id"]
    for i, label in enumerate(labels):
        _post(
            f"/api/hr/checklist-templates/{tid}/items", owner,
            {"order": i, "label": label}, slug=slug,
        )
    return tid


def _hire(owner, slug, employee_no="E-100"):
    return _post(
        "/api/hr/employees", owner, _employee_body(employee_no=employee_no), slug=slug
    ).json()["id"]


def _dispatch(tenant):
    with tenant_context(tenant):
        events.dispatch_pending()


def test_hire_spawns_onboarding_run_with_pending_items(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck1")
    _mk_template(owner, "hrck1", trigger="onboarding")
    eid = _hire(owner, "hrck1")
    _dispatch(tenant)

    runs = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck1").json()
    assert len(runs) == 1
    run = runs[0]
    assert run["trigger"] == "onboarding"
    assert run["status"] == "open"
    assert len(run["items"]) == 2
    assert all(i["status"] == "pending" for i in run["items"])


def test_replayed_hire_event_does_not_duplicate_run(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck2")
    _mk_template(owner, "hrck2", trigger="onboarding")
    eid = _hire(owner, "hrck2")
    _dispatch(tenant)

    with tenant_context(tenant):
        original = OutboxEvent.objects.get(name="hr.employee.hired", payload__employee_id=eid)
        OutboxEvent.objects.create(
            name="hr.employee.hired", producer="hr", payload=original.payload
        )
        events.dispatch_pending()

    runs = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck2").json()
    assert len(runs) == 1


def test_terminate_spawns_offboarding_run(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck3")
    _mk_template(owner, "hrck3", trigger="offboarding")
    eid = _hire(owner, "hrck3")
    _dispatch(tenant)
    assert _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck3").json() == []

    _post(
        f"/api/hr/employees/{eid}/terminate", owner,
        {"effective_date": "2026-12-10"}, slug="hrck3",
    )
    _dispatch(tenant)

    runs = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck3").json()
    assert len(runs) == 1
    assert runs[0]["trigger"] == "offboarding"


def test_complete_last_item_flips_run_to_done(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck4")
    _mk_template(owner, "hrck4", trigger="onboarding")
    eid = _hire(owner, "hrck4")
    _dispatch(tenant)

    run = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck4").json()[0]
    run_id = run["id"]
    item_a, item_b = run["items"]

    r = _post(
        f"/api/hr/checklists/{run_id}/items/{item_a['id']}/complete", owner, {}, slug="hrck4"
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "done"
    assert body["completed_by"] is not None
    assert body["completed_at"] is not None

    mid = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck4").json()[0]
    assert mid["status"] == "open"

    r2 = _post(
        f"/api/hr/checklists/{run_id}/items/{item_b['id']}/complete", owner, {}, slug="hrck4"
    )
    assert r2.status_code == 200

    done = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck4").json()[0]
    assert done["status"] == "done"


def test_complete_item_wrong_run_id_404(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck5")
    _mk_template(owner, "hrck5", trigger="onboarding")
    _mk_template(owner, "hrck5", trigger="offboarding")
    eid = _hire(owner, "hrck5")
    _dispatch(tenant)
    _post(
        f"/api/hr/employees/{eid}/terminate", owner,
        {"effective_date": "2026-12-10"}, slug="hrck5",
    )
    _dispatch(tenant)

    runs = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck5").json()
    assert len(runs) == 2
    run_a, run_b = runs
    item_of_a = run_a["items"][0]["id"]

    r = _post(
        f"/api/hr/checklists/{run_b['id']}/items/{item_of_a}/complete", owner, {}, slug="hrck5"
    )
    assert r.status_code == 404


def test_complete_already_done_item_409(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck6")
    _mk_template(owner, "hrck6", trigger="onboarding")
    eid = _hire(owner, "hrck6")
    _dispatch(tenant)

    run = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck6").json()[0]
    item_id = run["items"][0]["id"]

    r1 = _post(
        f"/api/hr/checklists/{run['id']}/items/{item_id}/complete", owner, {}, slug="hrck6"
    )
    assert r1.status_code == 200
    r2 = _post(
        f"/api/hr/checklists/{run['id']}/items/{item_id}/complete", owner, {}, slug="hrck6"
    )
    assert r2.status_code == 409


def test_hire_with_no_active_template_spawns_nothing(synced, provision):
    tenant, owner = _setup_no_templates(provision, "hrck7")
    eid = _hire(owner, "hrck7")
    _dispatch(tenant)

    runs = _get(f"/api/hr/employees/{eid}/checklists", owner, slug="hrck7").json()
    assert runs == []

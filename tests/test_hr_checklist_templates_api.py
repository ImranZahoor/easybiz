from tests.test_hr_positions_api import _add_user, _delete, _get, _patch, _post, _setup


def _mk_template(owner, slug, **over):
    """Create a checklist template and return its id."""
    body = {"name": "New hire", "trigger": "onboarding"}
    body.update(over)
    return _post("/api/hr/checklist-templates", owner, body, slug=slug).json()["id"]


def test_create_checklist_template(synced, provision):
    _, owner = _setup(provision, "hrchk1")
    r = _post(
        "/api/hr/checklist-templates", owner, {"name": "New hire", "trigger": "onboarding"},
        slug="hrchk1",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["name"] == "New hire" and body["trigger"] == "onboarding"
    assert body["is_active"] is True
    assert body["items"] == []

    listed = _get("/api/hr/checklist-templates", owner, slug="hrchk1").json()
    assert any(t["id"] == body["id"] for t in listed)


def test_add_item_to_template(synced, provision):
    _, owner = _setup(provision, "hrchk2")
    tid = _mk_template(owner, "hrchk2")
    r = _post(
        f"/api/hr/checklist-templates/{tid}/items", owner,
        {"order": 1, "label": "Collect ID", "assignee_role": "hr_admin"}, slug="hrchk2",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["label"] == "Collect ID" and body["assignee_role"] == "hr_admin"
    assert body["template_id"] == tid

    items = _get(f"/api/hr/checklist-templates/{tid}/items", owner, slug="hrchk2").json()
    assert any(i["id"] == body["id"] for i in items)


def test_list_templates_filters_by_trigger(synced, provision):
    _, owner = _setup(provision, "hrchk3")
    _mk_template(owner, "hrchk3", name="Onboard", trigger="onboarding")
    _mk_template(owner, "hrchk3", name="Offboard", trigger="offboarding")

    onboarding = _get(
        "/api/hr/checklist-templates?trigger=onboarding", owner, slug="hrchk3"
    ).json()
    assert all(t["trigger"] == "onboarding" for t in onboarding)
    assert any(t["name"] == "Onboard" for t in onboarding)
    assert all(t["name"] != "Offboard" for t in onboarding)


def test_patch_template_renames_and_deactivates(synced, provision):
    _, owner = _setup(provision, "hrchk4")
    tid = _mk_template(owner, "hrchk4")
    r = _patch(
        f"/api/hr/checklist-templates/{tid}", owner,
        {"name": "New hire v2", "is_active": False}, slug="hrchk4",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "New hire v2" and body["is_active"] is False


def test_delete_item(synced, provision):
    _, owner = _setup(provision, "hrchk5")
    tid = _mk_template(owner, "hrchk5")
    iid = _post(
        f"/api/hr/checklist-templates/{tid}/items", owner,
        {"label": "Collect ID"}, slug="hrchk5",
    ).json()["id"]
    r = _delete(f"/api/hr/checklist-templates/{tid}/items/{iid}", owner, slug="hrchk5")
    assert r.status_code == 204
    items = _get(f"/api/hr/checklist-templates/{tid}/items", owner, slug="hrchk5").json()
    assert all(i["id"] != iid for i in items)


def test_item_scoped_to_its_template_404(synced, provision):
    _, owner = _setup(provision, "hrchk6")
    tid1 = _mk_template(owner, "hrchk6", name="Tmpl1")
    tid2 = _mk_template(owner, "hrchk6", name="Tmpl2")
    iid = _post(
        f"/api/hr/checklist-templates/{tid1}/items", owner,
        {"label": "Collect ID"}, slug="hrchk6",
    ).json()["id"]

    r = _delete(f"/api/hr/checklist-templates/{tid2}/items/{iid}", owner, slug="hrchk6")
    assert r.status_code == 404

    still_there = _get(
        f"/api/hr/checklist-templates/{tid1}/items", owner, slug="hrchk6"
    ).json()
    assert any(i["id"] == iid for i in still_there)


def test_create_template_without_checklist_manage_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hrchk7")
    _, tok = _add_user(tenant, "u@hrchk7.test", ["hr_manager"])  # no hr.checklist.manage
    r = _post(
        "/api/hr/checklist-templates", tok, {"name": "New hire", "trigger": "onboarding"},
        slug="hrchk7",
    )
    assert r.status_code == 403


def test_items_returned_ordered_by_order(synced, provision):
    _, owner = _setup(provision, "hrchk8")
    tid = _mk_template(owner, "hrchk8")
    _post(
        f"/api/hr/checklist-templates/{tid}/items", owner,
        {"order": 2, "label": "Second"}, slug="hrchk8",
    )
    _post(
        f"/api/hr/checklist-templates/{tid}/items", owner,
        {"order": 1, "label": "First"}, slug="hrchk8",
    )
    items = _get(f"/api/hr/checklist-templates/{tid}/items", owner, slug="hrchk8").json()
    assert [i["label"] for i in items] == ["First", "Second"]

    template = _get("/api/hr/checklist-templates", owner, slug="hrchk8").json()
    matched = next(t for t in template if t["id"] == tid)
    assert [i["label"] for i in matched["items"]] == ["First", "Second"]

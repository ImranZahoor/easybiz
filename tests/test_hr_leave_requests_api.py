from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.modules.hr.models import LeaveBalance
from django.test import Client

from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _wf_task(rid, tok, slug):
    tasks = Client().get(
        "/api/core/workflow/my-tasks?request_type=hr.leave",
        HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {tok}",
    ).json()
    return next((t for t in tasks if t["entity_id"] == rid), None)


def _wf_act(rid, tok, slug, decision, comment=""):
    task = _wf_task(rid, tok, slug)
    return Client().post(
        f"/api/core/workflow/tasks/{task['id']}/act",
        data={"decision": decision, "comment": comment}, content_type="application/json",
        HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {tok}",
    )


def _leave_type_body(**over):
    body = {"code": "ANNUAL", "name": "Annual", "requires_approval": True, "allow_negative": True}
    body.update(over)
    return body


def _mk_leave_type(owner, slug, **over):
    return _post("/api/hr/leave-types", owner, _leave_type_body(**over), slug=slug).json()


def _mk_default_calendar(owner, slug):
    _post(
        "/api/hr/calendars",
        owner,
        {"code": "MAIN", "name": "Main", "is_default": True, "weekend_days": [5, 6]},
        slug=slug,
    )


def _employee_body(**over):
    body = {
        "employee_no": "E-100",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-01",
    }
    body.update(over)
    return body


def _mk_employee(owner, slug, **over):
    return _post("/api/hr/employees", owner, _employee_body(**over), slug=slug).json()["id"]


def _leave_body(leave_type_code, start, end, **over):
    body = {"leave_type_code": leave_type_code, "start_date": start, "end_date": end}
    body.update(over)
    return body


def test_create_leave_pending_with_computed_working_days(synced, provision):
    _, owner = _setup(provision, "hrlr1")
    _mk_default_calendar(owner, "hrlr1")
    lt = _mk_leave_type(owner, "hrlr1")
    eid = _mk_employee(owner, "hrlr1")
    r = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-04", employee_id=eid),
        slug="hrlr1",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "pending"
    assert Decimal(body["working_days"]) == Decimal("3")


def test_approve_by_different_user_debits_and_publishes_once(synced, provision):
    tenant, owner = _setup(provision, "hrlr2")
    _mk_default_calendar(owner, "hrlr2")
    lt = _mk_leave_type(owner, "hrlr2")
    eid = _mk_employee(owner, "hrlr2")
    with tenant_context(tenant):
        LeaveBalance.objects.create(
            employee_id=eid, leave_type_id=lt["id"], year=2026, balance=Decimal("5")
        )
    _, approver = _add_user(tenant, "appr@hrlr2.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr2",
    ).json()["id"]
    r = _wf_act(rid, approver, "hrlr2", "approve")
    assert r.status_code == 200
    assert r.json()["status"] == "approved"
    with tenant_context(tenant):
        events = OutboxEvent.objects.filter(name="hr.leave.approved")
        assert events.count() == 1
        payload = events.first().payload
        assert payload["request_id"] == rid
        assert payload["employee_id"] == eid
        balance = LeaveBalance.objects.get(employee_id=eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("3")


def test_overlapping_request_422(synced, provision):
    _, owner = _setup(provision, "hrlr3")
    _mk_default_calendar(owner, "hrlr3")
    lt = _mk_leave_type(owner, "hrlr3")
    eid = _mk_employee(owner, "hrlr3")
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-05", employee_id=eid),
        slug="hrlr3",
    )
    r = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-04", "2026-03-06", employee_id=eid),
        slug="hrlr3",
    )
    assert r.status_code == 422
    assert "overlaps" in r.json()["detail"]


def test_rejected_request_dates_are_reretestable(synced, provision):
    tenant, owner = _setup(provision, "hrlr4")
    _mk_default_calendar(owner, "hrlr4")
    lt = _mk_leave_type(owner, "hrlr4")
    eid = _mk_employee(owner, "hrlr4")
    _, approver = _add_user(tenant, "appr@hrlr4.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr4",
    ).json()["id"]
    reject = _wf_act(rid, approver, "hrlr4", "reject", "no")
    assert reject.status_code == 200
    assert reject.json()["status"] == "rejected"
    r = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr4",
    )
    assert r.status_code == 201


def test_self_approval_rejected(synced, provision):
    tenant, owner = _setup(provision, "hrlr5")
    _mk_default_calendar(owner, "hrlr5")
    lt = _mk_leave_type(owner, "hrlr5")
    approver_user, approver_tok = _add_user(tenant, "appr@hrlr5.test", ["hr_manager"])
    eid = _mk_employee(owner, "hrlr5", employee_no="E-5", user_id=str(approver_user.id))
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr5",
    ).json()["id"]
    # the requester is the only hr_manager, so separation-of-duties leaves no one to approve
    assert _wf_task(rid, approver_tok, "hrlr5") is None


def test_auto_approve_requires_approval_false(synced, provision):
    tenant, owner = _setup(provision, "hrlr6")
    _mk_default_calendar(owner, "hrlr6")
    lt = _mk_leave_type(owner, "hrlr6", requires_approval=False)
    eid = _mk_employee(owner, "hrlr6")
    r = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr6",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "approved"
    with tenant_context(tenant):
        events = OutboxEvent.objects.filter(name="hr.leave.approved")
        assert events.count() == 1
        balance = LeaveBalance.objects.get(employee_id=eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("-2")


def test_cancel_repays_balance(synced, provision):
    tenant, owner = _setup(provision, "hrlr7")
    _mk_default_calendar(owner, "hrlr7")
    lt = _mk_leave_type(owner, "hrlr7")
    eid = _mk_employee(owner, "hrlr7")
    with tenant_context(tenant):
        LeaveBalance.objects.create(
            employee_id=eid, leave_type_id=lt["id"], year=2026, balance=Decimal("5")
        )
    _, approver = _add_user(tenant, "appr@hrlr7.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr7",
    ).json()["id"]
    _wf_act(rid, approver, "hrlr7", "approve")
    with tenant_context(tenant):
        balance = LeaveBalance.objects.get(employee_id=eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("3")
    r = _post(f"/api/hr/leave/{rid}/cancel", owner, {}, slug="hrlr7")
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"
    with tenant_context(tenant):
        balance = LeaveBalance.objects.get(employee_id=eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("5")


def test_cancel_pending_leaves_balance_untouched(synced, provision):
    tenant, owner = _setup(provision, "hrlr8")
    _mk_default_calendar(owner, "hrlr8")
    lt = _mk_leave_type(owner, "hrlr8")
    eid = _mk_employee(owner, "hrlr8")
    with tenant_context(tenant):
        LeaveBalance.objects.create(
            employee_id=eid, leave_type_id=lt["id"], year=2026, balance=Decimal("5")
        )
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr8",
    ).json()["id"]
    r = _post(f"/api/hr/leave/{rid}/cancel", owner, {}, slug="hrlr8")
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"
    with tenant_context(tenant):
        balance = LeaveBalance.objects.get(employee_id=eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("5")


def test_cancel_cancelled_409(synced, provision):
    _, owner = _setup(provision, "hrlr9")
    _mk_default_calendar(owner, "hrlr9")
    lt = _mk_leave_type(owner, "hrlr9")
    eid = _mk_employee(owner, "hrlr9")
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr9",
    ).json()["id"]
    _post(f"/api/hr/leave/{rid}/cancel", owner, {}, slug="hrlr9")
    r = _post(f"/api/hr/leave/{rid}/cancel", owner, {}, slug="hrlr9")
    assert r.status_code == 409


def test_approve_non_pending_409(synced, provision):
    tenant, owner = _setup(provision, "hrlr10")
    _mk_default_calendar(owner, "hrlr10")
    lt = _mk_leave_type(owner, "hrlr10")
    eid = _mk_employee(owner, "hrlr10")
    _, approver = _add_user(tenant, "appr@hrlr10.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr10",
    ).json()["id"]
    first = _wf_act(rid, approver, "hrlr10", "approve")
    assert first.status_code == 200 and first.json()["status"] == "approved"
    # the task is consumed once the request is decided — no pending task remains to re-approve
    assert _wf_task(rid, approver, "hrlr10") is None


def test_get_leave_read_all_sees_all(synced, provision):
    tenant, owner = _setup(provision, "hrlr11")
    _mk_default_calendar(owner, "hrlr11")
    lt = _mk_leave_type(owner, "hrlr11")
    e1 = _mk_employee(owner, "hrlr11", employee_no="E-11a")
    e2 = _mk_employee(owner, "hrlr11", employee_no="E-11b")
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=e1),
        slug="hrlr11",
    )
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-10", "2026-03-11", employee_id=e2),
        slug="hrlr11",
    )
    r = _get("/api/hr/leave", owner, slug="hrlr11")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert {e1, e2} <= employee_ids


def test_get_leave_own_only_for_request_only_caller(synced, provision):
    tenant, owner = _setup(provision, "hrlr12")
    _mk_default_calendar(owner, "hrlr12")
    lt = _mk_leave_type(owner, "hrlr12")
    requester_user, requester_tok = _add_user(tenant, "req@hrlr12.test", ["hr_employee"])
    own_eid = _mk_employee(
        owner, "hrlr12", employee_no="E-12a", user_id=str(requester_user.id)
    )
    other_eid = _mk_employee(owner, "hrlr12", employee_no="E-12b")
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=own_eid),
        slug="hrlr12",
    )
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-10", "2026-03-11", employee_id=other_eid),
        slug="hrlr12",
    )
    r = _get(f"/api/hr/leave?employee_id={other_eid}", requester_tok, slug="hrlr12")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert employee_ids == {own_eid}


def test_cancel_another_employees_request_404(synced, provision):
    tenant, owner = _setup(provision, "hrlr13")
    _mk_default_calendar(owner, "hrlr13")
    lt = _mk_leave_type(owner, "hrlr13")
    a_eid = _mk_employee(owner, "hrlr13", employee_no="E-13a")
    with tenant_context(tenant):
        LeaveBalance.objects.create(
            employee_id=a_eid, leave_type_id=lt["id"], year=2026, balance=Decimal("5")
        )
    _, approver = _add_user(tenant, "appr@hrlr13.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=a_eid),
        slug="hrlr13",
    ).json()["id"]
    _wf_act(rid, approver, "hrlr13", "approve")
    b_user, b_tok = _add_user(tenant, "b@hrlr13.test", ["hr_employee"])
    _mk_employee(owner, "hrlr13", employee_no="E-13b", user_id=str(b_user.id))
    r = _post(f"/api/hr/leave/{rid}/cancel", b_tok, {}, slug="hrlr13")
    assert r.status_code == 404
    status = _get(f"/api/hr/leave?employee_id={a_eid}", owner, slug="hrlr13").json()[0]["status"]
    assert status == "approved"
    with tenant_context(tenant):
        balance = LeaveBalance.objects.get(employee_id=a_eid, leave_type_id=lt["id"], year=2026)
        assert balance.balance == Decimal("3")


def test_manager_can_cancel_another_employees_request(synced, provision):
    tenant, owner = _setup(provision, "hrlr14")
    _mk_default_calendar(owner, "hrlr14")
    lt = _mk_leave_type(owner, "hrlr14")
    eid = _mk_employee(owner, "hrlr14")
    _, manager = _add_user(tenant, "mgr@hrlr14.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid),
        slug="hrlr14",
    ).json()["id"]
    r = _post(f"/api/hr/leave/{rid}/cancel", manager, {}, slug="hrlr14")
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"


def test_employee_can_cancel_own_request(synced, provision):
    tenant, owner = _setup(provision, "hrlr15")
    _mk_default_calendar(owner, "hrlr15")
    lt = _mk_leave_type(owner, "hrlr15")
    user, tok = _add_user(tenant, "self@hrlr15.test", ["hr_employee"])
    _mk_employee(owner, "hrlr15", user_id=str(user.id))
    rid = _post(
        "/api/hr/leave",
        tok,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03"),
        slug="hrlr15",
    ).json()["id"]
    r = _post(f"/api/hr/leave/{rid}/cancel", tok, {}, slug="hrlr15")
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"


def test_get_leave_manager_without_request_perm_sees_all(synced, provision):
    tenant, owner = _setup(provision, "hrlr16")
    _mk_default_calendar(owner, "hrlr16")
    lt = _mk_leave_type(owner, "hrlr16")
    e1 = _mk_employee(owner, "hrlr16", employee_no="E-16a")
    e2 = _mk_employee(owner, "hrlr16", employee_no="E-16b")
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=e1),
        slug="hrlr16",
    )
    _post(
        "/api/hr/leave",
        owner,
        _leave_body(lt["code"], "2026-03-10", "2026-03-11", employee_id=e2),
        slug="hrlr16",
    )
    _, manager = _add_user(tenant, "mgr@hrlr16.test", ["hr_manager"])
    r = _get("/api/hr/leave", manager, slug="hrlr16")
    assert r.status_code == 200
    employee_ids = {row["employee_id"] for row in r.json()}
    assert {e1, e2} <= employee_ids


def _unpaid_setup(provision, slug, paid):
    tenant, owner = _setup(provision, slug)
    _mk_default_calendar(owner, slug)
    lt = _mk_leave_type(owner, slug, code="LT", name="LT", paid=paid, allow_negative=False)
    eid = _mk_employee(owner, slug)
    _, approver = _add_user(tenant, f"appr@{slug}.test", ["hr_manager"])
    rid = _post(
        "/api/hr/leave", owner, _leave_body(lt["code"], "2026-03-02", "2026-03-03", employee_id=eid), slug=slug
    ).json()["id"]
    return tenant, owner, lt, eid, rid, approver


def test_unpaid_leave_approves_without_balance(synced, provision):
    _tenant, _owner, _lt, _eid, rid, approver = _unpaid_setup(provision, "hrunp1", paid=False)
    r = _wf_act(rid, approver, "hrunp1", "approve")
    assert r.status_code == 200 and r.json()["status"] == "approved"


def test_paid_leave_still_requires_balance(synced, provision):
    _tenant, _owner, _lt, _eid, rid, approver = _unpaid_setup(provision, "hrunp2", paid=True)
    r = _wf_act(rid, approver, "hrunp2", "approve")
    assert r.status_code == 422


def test_cancel_unpaid_does_not_credit(synced, provision):
    tenant, owner, lt, eid, rid, approver = _unpaid_setup(provision, "hrunp3", paid=False)
    _wf_act(rid, approver, "hrunp3", "approve")
    c = _post(f"/api/hr/leave/{rid}/cancel", owner, {}, slug="hrunp3")
    assert c.status_code == 200
    with tenant_context(tenant):
        bal = LeaveBalance.objects.filter(employee_id=eid, leave_type_id=lt["id"]).first()
        assert bal is None or bal.balance == Decimal("0")

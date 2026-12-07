from datetime import timedelta

from django.utils import timezone

from tests.test_timesheets_entries_api import _add_user, _project, _setup
from tests.test_timesheets_projects_api import _get, _post


def _week_bounds():
    today = timezone.localdate()
    start = today - timedelta(days=today.weekday())
    return start, start + timedelta(days=6)


def _entry(pid, slug, token, work_date, hours):
    return _post(
        "/api/timesheets/entries",
        token,
        {"project_id": pid, "work_date": work_date.isoformat(), "hours": str(hours)},
        slug=slug,
    ).json()["id"]


def test_week_summary_totals_and_days(synced, provision):
    tenant, owner = _setup(provision, "tss1")
    pid = _project(owner, "tss1")
    _, tok = _add_user(tenant, "u@tss1.test", ["timesheet_user"])
    _, appr = _add_user(tenant, "app@tss1.test", ["timesheet_approver"])
    start, end = _week_bounds()
    mon = start
    tue = start + timedelta(days=1)
    wed = start + timedelta(days=2)
    thu = start + timedelta(days=3)

    e_mon = _entry(pid, "tss1", tok, mon, "8.00")
    _post(f"/api/timesheets/entries/{e_mon}/submit", tok, {}, slug="tss1")
    _post(f"/api/timesheets/entries/{e_mon}/approve", appr, {}, slug="tss1")

    e_tue_a = _entry(pid, "tss1", tok, tue, "4.00")
    _post(f"/api/timesheets/entries/{e_tue_a}/submit", tok, {}, slug="tss1")
    _post(f"/api/timesheets/entries/{e_tue_a}/approve", appr, {}, slug="tss1")

    e_tue_r = _entry(pid, "tss1", tok, tue, "3.50")
    _post(f"/api/timesheets/entries/{e_tue_r}/submit", tok, {}, slug="tss1")
    _post(f"/api/timesheets/entries/{e_tue_r}/reject", appr, {"reason": "nope"}, slug="tss1")

    e_wed = _entry(pid, "tss1", tok, wed, "6.00")
    _post(f"/api/timesheets/entries/{e_wed}/submit", tok, {}, slug="tss1")

    _entry(pid, "tss1", tok, thu, "2.00")
    _entry(pid, "tss1", tok, thu, "1.50")

    r = _get("/api/timesheets/summary", tok, slug="tss1")
    assert r.status_code == 200
    body = r.json()["my_week"]
    assert body["start"] == start.isoformat()
    assert body["end"] == end.isoformat()
    assert body["total_hours"] == 25.0  # 8 + (4+3.5) + 6 + (2+1.5 drafts) — drafts count as logged hours
    assert body["draft_count"] == 2
    assert len(body["days"]) == 7
    assert [d["date"] for d in body["days"]] == [
        (start + timedelta(days=i)).isoformat() for i in range(7)
    ]
    day_by_date = {d["date"]: d for d in body["days"]}
    tue_day = day_by_date[tue.isoformat()]
    assert tue_day["hours"] == 7.5
    assert tue_day["approved"] >= 1 and tue_day["rejected"] >= 1
    thu_day = day_by_date[thu.isoformat()]
    assert thu_day["draft"] == 2
    assert thu_day["hours"] == 3.5  # draft hours are included in the day total


def test_review_totals_for_approver_and_none_for_non_approver(synced, provision):
    tenant, owner = _setup(provision, "tss2")
    pid = _project(owner, "tss2")
    _, tok_a = _add_user(tenant, "a@tss2.test", ["timesheet_user"])
    _, tok_b = _add_user(tenant, "b@tss2.test", ["timesheet_user"])
    _, appr = _add_user(tenant, "app@tss2.test", ["timesheet_approver"])
    start, _ = _week_bounds()

    e_a = _entry(pid, "tss2", tok_a, start, "2.00")
    _post(f"/api/timesheets/entries/{e_a}/submit", tok_a, {}, slug="tss2")
    e_b = _entry(pid, "tss2", tok_b, start, "4.00")
    _post(f"/api/timesheets/entries/{e_b}/submit", tok_b, {}, slug="tss2")

    approver_view = _get("/api/timesheets/summary", appr, slug="tss2").json()
    assert approver_view["review"] == {"waiting_count": 2, "waiting_hours": 6.0, "people": 2}

    non_approver_view = _get("/api/timesheets/summary", tok_a, slug="tss2").json()
    assert non_approver_view["review"] is None


def test_week_summary_empty_for_user_with_no_entries(synced, provision):
    tenant, owner = _setup(provision, "tss3")
    _project(owner, "tss3")
    _, tok = _add_user(tenant, "u@tss3.test", ["timesheet_user"])

    r = _get("/api/timesheets/summary", tok, slug="tss3")
    body = r.json()["my_week"]
    assert body["total_hours"] == 0
    assert body["draft_count"] == 0
    assert len(body["days"]) == 7
    assert all(d["hours"] == 0 and d["draft"] == 0 for d in body["days"])
    assert r.json()["my_rejected_count"] == 0

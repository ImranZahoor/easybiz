from tests.test_hr_positions_api import _add_user, _delete, _get, _patch, _post, _setup


def _calendar_body(**over):
    body = {"code": "MAIN", "name": "Main calendar"}
    body.update(over)
    return body


def _mk_calendar(owner, slug, **over):
    """Create a calendar and return its id."""
    return _post("/api/hr/calendars", owner, _calendar_body(**over), slug=slug).json()["id"]


def test_create_calendar(synced, provision):
    _, owner = _setup(provision, "hrcal1")
    r = _post("/api/hr/calendars", owner, _calendar_body(), slug="hrcal1")
    assert r.status_code == 201
    body = r.json()
    assert body["code"] == "MAIN" and body["name"] == "Main calendar"
    assert body["weekend_days"] == [5, 6]


def test_list_calendars_includes_created(synced, provision):
    _, owner = _setup(provision, "hrcal2")
    _post("/api/hr/calendars", owner, _calendar_body(), slug="hrcal2")
    codes = [c["code"] for c in _get("/api/hr/calendars", owner, slug="hrcal2").json()]
    assert "MAIN" in codes


def test_duplicate_calendar_code_409(synced, provision):
    _, owner = _setup(provision, "hrcal3")
    _post("/api/hr/calendars", owner, _calendar_body(), slug="hrcal3")
    r = _post("/api/hr/calendars", owner, _calendar_body(name="Other"), slug="hrcal3")
    assert r.status_code == 409


def test_patch_calendar_sets_default(synced, provision):
    _, owner = _setup(provision, "hrcal4")
    cid = _mk_calendar(owner, "hrcal4")
    r = _patch(f"/api/hr/calendars/{cid}", owner, {"is_default": True}, slug="hrcal4")
    assert r.status_code == 200
    assert r.json()["is_default"] is True


def test_add_holiday_appears_in_list(synced, provision):
    _, owner = _setup(provision, "hrcal5")
    cid = _mk_calendar(owner, "hrcal5")
    r = _post(
        f"/api/hr/calendars/{cid}/holidays",
        owner,
        {"date": "2026-12-25", "name": "Christmas"},
        slug="hrcal5",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["date"] == "2026-12-25" and body["name"] == "Christmas"

    listed = _get(f"/api/hr/calendars/{cid}/holidays", owner, slug="hrcal5").json()
    assert any(h["id"] == body["id"] for h in listed)


def test_duplicate_holiday_date_409(synced, provision):
    _, owner = _setup(provision, "hrcal6")
    cid = _mk_calendar(owner, "hrcal6")
    _post(
        f"/api/hr/calendars/{cid}/holidays",
        owner,
        {"date": "2026-12-25", "name": "Christmas"},
        slug="hrcal6",
    )
    r = _post(
        f"/api/hr/calendars/{cid}/holidays",
        owner,
        {"date": "2026-12-25", "name": "Dup"},
        slug="hrcal6",
    )
    assert r.status_code == 409


def test_delete_holiday(synced, provision):
    _, owner = _setup(provision, "hrcal7")
    cid = _mk_calendar(owner, "hrcal7")
    hid = _post(
        f"/api/hr/calendars/{cid}/holidays",
        owner,
        {"date": "2026-12-25", "name": "Christmas"},
        slug="hrcal7",
    ).json()["id"]
    r = _delete(f"/api/hr/calendars/{cid}/holidays/{hid}", owner, slug="hrcal7")
    assert r.status_code == 204
    listed = _get(f"/api/hr/calendars/{cid}/holidays", owner, slug="hrcal7").json()
    assert all(h["id"] != hid for h in listed)


def test_holiday_scoped_to_its_calendar_404(synced, provision):
    _, owner = _setup(provision, "hrcal8")
    cid1 = _mk_calendar(owner, "hrcal8", code="CAL1")
    cid2 = _mk_calendar(owner, "hrcal8", code="CAL2")
    hid = _post(
        f"/api/hr/calendars/{cid1}/holidays",
        owner,
        {"date": "2026-12-25", "name": "Christmas"},
        slug="hrcal8",
    ).json()["id"]

    # GET under the wrong calendar does not surface the holiday (scoped by calendar_id).
    listed = _get(f"/api/hr/calendars/{cid2}/holidays", owner, slug="hrcal8").json()
    assert all(h["id"] != hid for h in listed)

    # DELETE under the wrong calendar 404s and leaves it intact.
    r = _delete(f"/api/hr/calendars/{cid2}/holidays/{hid}", owner, slug="hrcal8")
    assert r.status_code == 404
    still_there = _get(f"/api/hr/calendars/{cid1}/holidays", owner, slug="hrcal8").json()
    assert any(h["id"] == hid for h in still_there)


def test_calendars_read_requires_employee_read_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hrcal9")
    _, tok = _add_user(tenant, "u@hrcal9.test", [])
    r = _get("/api/hr/calendars", tok, slug="hrcal9")
    assert r.status_code == 403


def test_calendar_write_requires_settings_manage_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hrcal10")
    _, tok = _add_user(tenant, "u@hrcal10.test", ["hr_manager"])  # no hr.settings.manage
    r = _post("/api/hr/calendars", tok, _calendar_body(), slug="hrcal10")
    assert r.status_code == 403


def test_holiday_write_requires_settings_manage_perm_403(synced, provision):
    tenant, owner = _setup(provision, "hrcal11")
    cid = _mk_calendar(owner, "hrcal11")
    _, tok = _add_user(tenant, "u@hrcal11.test", ["hr_manager"])  # no hr.settings.manage
    r = _post(
        f"/api/hr/calendars/{cid}/holidays",
        tok,
        {"date": "2026-12-25", "name": "Christmas"},
        slug="hrcal11",
    )
    assert r.status_code == 403


def test_calendars_list_includes_holiday_count(synced, provision):
    _, owner = _setup(provision, "hrcalhc")
    cid = _mk_calendar(owner, "hrcalhc")
    path = f"/api/hr/calendars/{cid}/holidays"
    _post(path, owner, {"date": "2026-12-25", "name": "Christmas"}, slug="hrcalhc")
    _post(path, owner, {"date": "2026-01-01", "name": "New Year"}, slug="hrcalhc")
    rows = _get("/api/hr/calendars", owner, slug="hrcalhc").json()
    row = next(c for c in rows if c["id"] == cid)
    assert row["holiday_count"] == 2

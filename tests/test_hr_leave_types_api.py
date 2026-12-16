from tests.test_hr_positions_api import _add_user, _get, _patch, _post, _setup


def test_create_leave_type(synced, provision):
    _, owner = _setup(provision, "hrlt1")
    r = _post(
        "/api/hr/leave-types",
        owner,
        {
            "code": "ANNUAL",
            "name": "Annual leave",
            "paid": True,
            "requires_approval": True,
            "accrual_rate": "1.50",
            "accrual_period": "monthly",
            "allow_negative": False,
        },
        slug="hrlt1",
    )
    assert r.status_code == 201
    body = r.json()
    assert body["code"] == "ANNUAL" and body["name"] == "Annual leave"
    assert body["accrual_rate"] == "1.50"


def test_list_leave_types_includes_created(synced, provision):
    _, owner = _setup(provision, "hrlt2")
    _post(
        "/api/hr/leave-types",
        owner,
        {"code": "SICK", "name": "Sick leave"},
        slug="hrlt2",
    )
    codes = [lt["code"] for lt in _get("/api/hr/leave-types", owner, slug="hrlt2").json()]
    assert "SICK" in codes


def test_duplicate_code_409(synced, provision):
    _, owner = _setup(provision, "hrlt3")
    _post("/api/hr/leave-types", owner, {"code": "ANNUAL", "name": "Annual"}, slug="hrlt3")
    r = _post("/api/hr/leave-types", owner, {"code": "ANNUAL", "name": "Dup"}, slug="hrlt3")
    assert r.status_code == 409


def test_patch_leave_type_renames_and_deactivates(synced, provision):
    _, owner = _setup(provision, "hrlt4")
    lt_id = _post(
        "/api/hr/leave-types", owner, {"code": "ANNUAL", "name": "Annual"}, slug="hrlt4"
    ).json()["id"]
    r = _patch(
        f"/api/hr/leave-types/{lt_id}",
        owner,
        {"name": "Annual (renamed)", "is_active": False},
        slug="hrlt4",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Annual (renamed)" and body["is_active"] is False


def test_create_leave_type_without_settings_manage_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hrlt5")
    _, tok = _add_user(tenant, "u@hrlt5.test", ["hr_manager"])
    r = _post("/api/hr/leave-types", tok, {"code": "ANNUAL", "name": "Annual"}, slug="hrlt5")
    assert r.status_code == 403


def test_list_leave_types_requires_read_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hrlt6")
    _, tok = _add_user(tenant, "u@hrlt6.test", [])
    r = _get("/api/hr/leave-types", tok, slug="hrlt6")
    assert r.status_code == 403


def test_decimal_fields_round_trip_as_strings(synced, provision):
    _, owner = _setup(provision, "hrlt7")
    r = _post(
        "/api/hr/leave-types",
        owner,
        {
            "code": "ANNUAL",
            "name": "Annual",
            "accrual_rate": "1.50",
            "carryover_cap": "5.00",
            "max_balance": "20.00",
        },
        slug="hrlt7",
    )
    body = r.json()
    assert body["accrual_rate"] == "1.50"
    assert body["carryover_cap"] == "5.00"
    assert body["max_balance"] == "20.00"


def test_probation_allowance_round_trips(synced, provision):
    _, owner = _setup(provision, "hrltpa")
    created = _post(
        "/api/hr/leave-types",
        owner,
        {"code": "ANNUAL", "name": "Annual", "probation_allowance": "5.00"},
        slug="hrltpa",
    )
    assert created.status_code == 201
    assert created.json()["probation_allowance"] == "5.00"
    lt_id = created.json()["id"]
    patched = _patch(
        f"/api/hr/leave-types/{lt_id}", owner, {"probation_allowance": "6.00"}, slug="hrltpa"
    )
    assert patched.status_code == 200 and patched.json()["probation_allowance"] == "6.00"
    default = _post("/api/hr/leave-types", owner, {"code": "SICK", "name": "Sick"}, slug="hrltpa")
    assert default.json()["probation_allowance"] == "0"


def test_paid_flag_is_immutable_on_patch(synced, provision):
    _, owner = _setup(provision, "hrltim")
    lt = _post(
        "/api/hr/leave-types", owner, {"code": "ANNUAL", "name": "Annual", "paid": True}, slug="hrltim"
    ).json()
    assert lt["paid"] is True
    r = _patch(f"/api/hr/leave-types/{lt['id']}", owner, {"paid": False, "name": "Renamed"}, slug="hrltim")
    assert r.status_code == 200
    assert r.json()["paid"] is True  # paid cannot be changed after creation
    assert r.json()["name"] == "Renamed"  # other fields still edit

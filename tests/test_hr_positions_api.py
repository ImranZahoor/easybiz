from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users


def _setup(provision, slug):
    """Provision an hr tenant; return (tenant, owner_token)."""
    tenant = provision(slug=slug, modules=("hr",))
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


def _post(path, token, body, slug="hr1"):
    return Client().post(
        path,
        data=body,
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def _get(path, token, slug="hr1"):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _patch(path, token, body, slug="hr1"):
    return Client().patch(
        path,
        data=body,
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def _delete(path, token, slug="hr1"):
    return Client().delete(
        path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )


def test_create_position(synced, provision):
    _, owner = _setup(provision, "hr1")
    gid = _post("/api/hr/grades", owner, {"code": "L3", "name": "Level 3"}, slug="hr1").json()["id"]
    r = _post("/api/hr/positions", owner, {"title": "Engineer", "grade_id": gid}, slug="hr1")
    assert r.status_code == 201
    body = r.json()
    assert body["title"] == "Engineer" and body["grade_code"] == "L3" and body["is_active"] is True


def test_list_positions_includes_created(synced, provision):
    _, owner = _setup(provision, "hr2")
    _post("/api/hr/positions", owner, {"title": "Engineer"}, slug="hr2")
    titles = [p["title"] for p in _get("/api/hr/positions", owner, slug="hr2").json()]
    assert "Engineer" in titles


def test_patch_position_grade_change_returns_fresh_grade(synced, provision):
    _, owner = _setup(provision, "hrg1")
    a = _post("/api/hr/grades", owner, {"code": "A", "name": "Grade A"}, slug="hrg1").json()["id"]
    b = _post("/api/hr/grades", owner, {"code": "B", "name": "Grade B"}, slug="hrg1").json()["id"]
    pid = _post("/api/hr/positions", owner, {"title": "Eng", "grade_id": a}, slug="hrg1").json()["id"]
    r = _patch(f"/api/hr/positions/{pid}", owner, {"grade_id": b}, slug="hrg1")
    assert r.status_code == 200
    # the mutating response must reflect the NEW grade, not a stale cached one
    assert r.json()["grade_id"] == b and r.json()["grade_code"] == "B"


def test_position_rejects_unknown_grade(synced, provision):
    _, owner = _setup(provision, "hrg2")
    r = _post("/api/hr/positions", owner,
              {"title": "Eng", "grade_id": "00000000-0000-0000-0000-000000000000"}, slug="hrg2")
    assert r.status_code == 422


def test_position_carries_cadre(synced, provision):
    _, owner = _setup(provision, "hrc1")
    cid = _post("/api/hr/cadres", owner, {"code": "TECH", "name": "Technical IC"}, slug="hrc1").json()["id"]
    r = _post("/api/hr/positions", owner, {"title": "Engineer", "cadre_id": cid}, slug="hrc1")
    assert r.status_code == 201
    assert r.json()["cadre_code"] == "TECH" and r.json()["cadre_name"] == "Technical IC"


def test_position_rejects_unknown_cadre(synced, provision):
    _, owner = _setup(provision, "hrc2")
    r = _post("/api/hr/positions", owner,
              {"title": "Eng", "cadre_id": "00000000-0000-0000-0000-000000000000"}, slug="hrc2")
    assert r.status_code == 422


def test_patch_position_renames_and_deactivates(synced, provision):
    _, owner = _setup(provision, "hr3")
    pid = _post("/api/hr/positions", owner, {"title": "Engineer"}, slug="hr3").json()["id"]
    r = _patch(
        f"/api/hr/positions/{pid}", owner, {"title": "Senior Engineer", "is_active": False}, slug="hr3"
    )
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "Senior Engineer" and body["is_active"] is False


def test_create_position_without_manage_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hr4")
    _, tok = _add_user(tenant, "u@hr4.test", ["hr_manager"])
    r = _post("/api/hr/positions", tok, {"title": "Engineer"}, slug="hr4")
    assert r.status_code == 403


def test_list_positions_requires_read_perm_403(synced, provision):
    tenant, _ = _setup(provision, "hr5")
    _, tok = _add_user(tenant, "u@hr5.test", [])
    r = _get("/api/hr/positions", tok, slug="hr5")
    assert r.status_code == 403


def test_two_positions_can_be_created_without_a_code(synced, provision):
    _, owner = _setup(provision, "hr6")
    r1 = _post("/api/hr/positions", owner, {"title": "Engineer"}, slug="hr6")
    r2 = _post("/api/hr/positions", owner, {"title": "Manager"}, slug="hr6")
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["code"] is None and r2.json()["code"] is None


def test_duplicate_code_409(synced, provision):
    _, owner = _setup(provision, "hr7")
    _post("/api/hr/positions", owner, {"title": "A", "code": "ENG"}, slug="hr7")
    r = _post("/api/hr/positions", owner, {"title": "B", "code": "ENG"}, slug="hr7")
    assert r.status_code == 409

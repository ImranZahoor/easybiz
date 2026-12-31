import uuid

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users


def _owner(provision, slug):
    provision(slug=slug, modules=("production",))
    return Client().post("/api/auth/login", data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _post(path, token, body, slug):
    return Client().post(path, data=body, content_type="application/json",
                         HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _get(path, token, slug):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _patch(path, token, body, slug):
    return Client().patch(path, data=body, content_type="application/json",
                          HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _delete(path, token, slug):
    return Client().delete(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_operation_create_dup_and_immutable_code(synced, provision):
    owner = _owner(provision, "pra1")
    op = _post("/api/production/operations", owner, {"code": "stitch", "name": "Stitch", "unit": "dozen", "pieces_per_unit": "12"}, "pra1")
    assert op.status_code == 201 and op.json()["unit"] == "dozen"
    assert _post("/api/production/operations", owner, {"code": "stitch", "name": "Dup"}, "pra1").status_code == 409
    patched = _patch(f"/api/production/operations/{op.json()['id']}", owner, {"code": "other", "name": "Renamed"}, "pra1")
    assert patched.status_code == 200 and patched.json()["code"] == "stitch" and patched.json()["name"] == "Renamed"


def test_production_entries_idempotent_and_delete(synced, provision):
    owner = _owner(provision, "pra2")
    emp = str(uuid.uuid4())
    e = _post("/api/production/entries", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "12", "work_date": "2025-07-01", "source_key": "k1"}, "pra2")
    assert e.status_code == 201
    assert _post("/api/production/entries", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "12", "work_date": "2025-07-01", "source_key": "k1"}, "pra2").json()["id"] == e.json()["id"]
    assert len(_get(f"/api/production/entries?employee_id={emp}", owner, "pra2").json()) == 1
    assert _delete(f"/api/production/entries/{e.json()['id']}", owner, "pra2").status_code == 204
    assert _delete(f"/api/production/entries/{uuid.uuid4()}", owner, "pra2").status_code == 404


def test_team_production_rejections_worked_hours(synced, provision):
    owner = _owner(provision, "pra3")
    ou = str(uuid.uuid4())
    assert _post("/api/production/team-production", owner, {"org_unit_id": ou, "operation_code": "stitch", "quantity": "300", "work_date": "2025-07-01"}, "pra3").status_code == 201
    assert len(_get(f"/api/production/team-production?org_unit_id={ou}", owner, "pra3").json()) == 1
    emp = str(uuid.uuid4())
    assert _post("/api/production/rejections", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "5", "work_date": "2025-07-01", "reason": "holes"}, "pra3").status_code == 201
    wh = _post("/api/production/worked-hours", owner, {"employee_id": emp, "work_date": "2025-07-01", "hours": "8", "overtime_hours": "2", "idle_hours": "1"}, "pra3")
    assert wh.status_code == 201 and wh.json()["idle_hours"] == "1.00"


def test_team_rejection_api_idempotent_and_delete(synced, provision):
    owner = _owner(provision, "pra5")
    ou = str(uuid.uuid4())
    r = _post("/api/production/team-rejections", owner, {"org_unit_id": ou, "operation_code": "stitch", "quantity": "50", "work_date": "2025-07-01", "reason": "defects", "source_key": "tr1"}, "pra5")
    assert r.status_code == 201 and r.json()["org_unit_id"] == ou
    assert _post("/api/production/team-rejections", owner, {"org_unit_id": ou, "operation_code": "stitch", "quantity": "50", "work_date": "2025-07-01", "source_key": "tr1"}, "pra5").json()["id"] == r.json()["id"]
    assert len(_get(f"/api/production/team-rejections?org_unit_id={ou}", owner, "pra5").json()) == 1
    assert _delete(f"/api/production/team-rejections/{r.json()['id']}", owner, "pra5").status_code == 204
    assert _delete(f"/api/production/team-rejections/{uuid.uuid4()}", owner, "pra5").status_code == 404


def test_production_read_perm_required(synced, provision):
    provision(slug="pra4", modules=("production",))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pra4")
    with tenant_context(tenant):
        u = users.create_user("u@pra4.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/production/operations", tok, "pra4").status_code == 403

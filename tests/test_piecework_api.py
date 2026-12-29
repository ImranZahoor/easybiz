from datetime import date

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users


def _owner(provision, slug):
    provision(slug=slug, modules=("piecework",))
    return Client().post("/api/auth/login", data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _post(path, token, body, slug):
    return Client().post(path, data=body, content_type="application/json",
                         HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _get(path, token, slug):
    return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_operation_and_production_api(synced, provision):
    owner = _owner(provision, "pwa1")
    op = _post("/api/piecework/operations", owner, {"code": "stitch", "name": "Stitch", "rate": "5", "effective_from": "2025-01-01"}, "pwa1")
    assert op.status_code == 201 and op.json()["code"] == "stitch"
    assert any(o["code"] == "stitch" for o in _get("/api/piecework/operations", owner, "pwa1").json())
    import uuid
    emp = str(uuid.uuid4())
    prod = _post("/api/piecework/production", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "12", "work_date": "2025-07-01"}, "pwa1")
    assert prod.status_code == 201 and prod.json()["employee_id"] == emp
    assert len(_get(f"/api/piecework/production?employee_id={emp}", owner, "pwa1").json()) == 1


def test_production_read_perm_required(synced, provision):
    provision(slug="pwa2", modules=("piecework",))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwa2")
    with tenant_context(tenant):
        u = users.create_user("u@pwa2.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/piecework/operations", tok, "pwa2").status_code == 403


def _patch(path, token, body, slug):
    return Client().patch(path, data=body, content_type="application/json",
                          HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _delete(path, token, slug):
    return Client().delete(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_operation_dupe_date_409_and_code_immutable(synced, provision):
    owner = _owner(provision, "pwa3")
    body = {"code": "stitch", "name": "Stitch", "rate": "5", "effective_from": "2025-01-01"}
    first = _post("/api/piecework/operations", owner, body, "pwa3")
    assert first.status_code == 201
    assert _post("/api/piecework/operations", owner, body, "pwa3").status_code == 409  # same (code, date)
    # `code` isn't a patchable field — a stray code in the body is dropped, the row keeps its code.
    patched = _patch(f"/api/piecework/operations/{first.json()['id']}", owner, {"code": "other", "name": "Renamed"}, "pwa3")
    assert patched.status_code == 200 and patched.json()["code"] == "stitch" and patched.json()["name"] == "Renamed"


def test_production_delete_and_missing_404(synced, provision):
    import uuid
    owner = _owner(provision, "pwa4")
    _post("/api/piecework/operations", owner, {"code": "stitch", "name": "S", "rate": "5", "effective_from": "2025-01-01"}, "pwa4")
    emp = str(uuid.uuid4())
    pid = _post("/api/piecework/production", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "3", "work_date": "2025-07-01"}, "pwa4").json()["id"]
    assert _delete(f"/api/piecework/production/{pid}", owner, "pwa4").status_code == 204
    assert _delete(f"/api/piecework/production/{uuid.uuid4()}", owner, "pwa4").status_code == 404

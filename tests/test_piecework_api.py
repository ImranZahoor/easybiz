from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users


def _owner(provision, slug):
    provision(slug=slug, modules=("production", "piecework"))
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


def test_rate_api_create_dup_patch(synced, provision):
    owner = _owner(provision, "pwa1")
    r = _post("/api/piecework/rates", owner, {"operation_code": "stitch", "rate": "5", "effective_from": "2025-01-01"}, "pwa1")
    assert r.status_code == 201 and r.json()["operation_code"] == "stitch"
    assert _post("/api/piecework/rates", owner, {"operation_code": "stitch", "rate": "9", "effective_from": "2025-01-01"}, "pwa1").status_code == 409  # dup
    patched = _patch(f"/api/piecework/rates/{r.json()['id']}", owner, {"rate": "6"}, "pwa1")
    assert patched.status_code == 200 and Decimal(patched.json()["rate"]) == Decimal("6")
    assert any(x["operation_code"] == "stitch" for x in _get("/api/piecework/rates", owner, "pwa1").json())


def test_line_split_upsert(synced, provision):
    import uuid
    owner = _owner(provision, "pwa2")
    ou = str(uuid.uuid4())
    s = _post("/api/piecework/line-splits", owner, {"org_unit_id": ou, "allocation_method": "hours_weighted"}, "pwa2")
    assert s.status_code == 200 and s.json()["allocation_method"] == "hours_weighted"
    # upsert the same org unit → still one row
    _post("/api/piecework/line-splits", owner, {"org_unit_id": ou, "allocation_method": "equal"}, "pwa2")
    rows = _get("/api/piecework/line-splits", owner, "pwa2").json()
    assert len(rows) == 1 and rows[0]["allocation_method"] == "equal"


def test_rate_read_perm_required(synced, provision):
    provision(slug="pwa3", modules=("production", "piecework"))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwa3")
    with tenant_context(tenant):
        u = users.create_user("u@pwa3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/piecework/rates", tok, "pwa3").status_code == 403

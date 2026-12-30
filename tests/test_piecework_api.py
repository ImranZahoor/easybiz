from datetime import date
from decimal import Decimal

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


def test_operation_unit_round_trips(synced, provision):
    owner = _owner(provision, "pwu3")
    op = _post("/api/piecework/operations", owner, {"code": "pack", "name": "Pack", "rate": "60", "effective_from": "2025-01-01", "unit": "dozen", "pieces_per_unit": "12"}, "pwu3")
    assert op.status_code == 201 and op.json()["unit"] == "dozen" and Decimal(op.json()["pieces_per_unit"]) == Decimal("12")
    patched = _patch(f"/api/piecework/operations/{op.json()['id']}", owner, {"unit": "bundle", "pieces_per_unit": "24"}, "pwu3")
    assert patched.status_code == 200 and patched.json()["unit"] == "bundle"


def test_operation_dupe_date_409_and_code_immutable(synced, provision):
    owner = _owner(provision, "pwa3")
    body = {"code": "stitch", "name": "Stitch", "rate": "5", "effective_from": "2025-01-01"}
    first = _post("/api/piecework/operations", owner, body, "pwa3")
    assert first.status_code == 201
    assert _post("/api/piecework/operations", owner, body, "pwa3").status_code == 409  # same (code, date)
    # `code` isn't a patchable field — a stray code in the body is dropped, the row keeps its code.
    patched = _patch(f"/api/piecework/operations/{first.json()['id']}", owner, {"code": "other", "name": "Renamed"}, "pwa3")
    assert patched.status_code == 200 and patched.json()["code"] == "stitch" and patched.json()["name"] == "Renamed"


def test_worked_hours_api(synced, provision):
    import uuid
    owner = _owner(provision, "pwh1")
    emp = str(uuid.uuid4())
    r = _post("/api/piecework/worked-hours", owner, {"employee_id": emp, "work_date": "2025-07-01", "hours": "8", "overtime_hours": "2", "idle_hours": "1", "source_key": "wh-9"}, "pwh1")
    assert r.status_code == 201 and r.json()["hours"] == "8.00" and r.json()["overtime_hours"] == "2.00" and r.json()["idle_hours"] == "1.00"
    replay = _post("/api/piecework/worked-hours", owner, {"employee_id": emp, "work_date": "2025-07-01", "hours": "8", "overtime_hours": "2", "idle_hours": "1", "source_key": "wh-9"}, "pwh1")
    assert replay.status_code == 201 and replay.json()["id"] == r.json()["id"]  # idempotent
    mine = _get(f"/api/piecework/worked-hours?employee_id={emp}", owner, "pwh1").json()
    assert len(mine) == 1


def test_worked_hours_delete_and_404(synced, provision):
    import uuid
    owner = _owner(provision, "pwh2")
    pid = _post("/api/piecework/worked-hours", owner, {"employee_id": str(uuid.uuid4()), "work_date": "2025-07-01", "hours": "8"}, "pwh2").json()["id"]
    assert _delete(f"/api/piecework/worked-hours/{pid}", owner, "pwh2").status_code == 204
    assert _delete(f"/api/piecework/worked-hours/{uuid.uuid4()}", owner, "pwh2").status_code == 404


def test_worked_hours_read_perm_required(synced, provision):
    provision(slug="pwh3", modules=("piecework",))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwh3")
    with tenant_context(tenant):
        u = users.create_user("u@pwh3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/piecework/worked-hours", tok, "pwh3").status_code == 403


def test_rejection_api(synced, provision):
    import uuid
    owner = _owner(provision, "pwr1")
    emp = str(uuid.uuid4())
    r = _post("/api/piecework/rejections", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "30", "work_date": "2025-07-01", "reason": "holes", "source_key": "rj-1"}, "pwr1")
    assert r.status_code == 201 and r.json()["quantity"] == "30" and r.json()["reason"] == "holes"
    replay = _post("/api/piecework/rejections", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "30", "work_date": "2025-07-01", "source_key": "rj-1"}, "pwr1")
    assert replay.status_code == 201 and replay.json()["id"] == r.json()["id"]  # idempotent
    assert len(_get(f"/api/piecework/rejections?employee_id={emp}", owner, "pwr1").json()) == 1


def test_rejection_delete_and_404(synced, provision):
    import uuid
    owner = _owner(provision, "pwr2")
    rid = _post("/api/piecework/rejections", owner, {"employee_id": str(uuid.uuid4()), "operation_code": "stitch", "quantity": "5", "work_date": "2025-07-01"}, "pwr2").json()["id"]
    assert _delete(f"/api/piecework/rejections/{rid}", owner, "pwr2").status_code == 204
    assert _delete(f"/api/piecework/rejections/{uuid.uuid4()}", owner, "pwr2").status_code == 404


def test_rejection_read_perm_required(synced, provision):
    provision(slug="pwr3", modules=("piecework",))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwr3")
    with tenant_context(tenant):
        u = users.create_user("u@pwr3.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/piecework/rejections", tok, "pwr3").status_code == 403


def test_team_api_create_members_and_production(synced, provision):
    import uuid
    owner = _owner(provision, "pwtm1")
    t = _post("/api/piecework/teams", owner, {"code": "line1", "name": "Line 1", "allocation_method": "equal"}, "pwtm1")
    assert t.status_code == 201 and t.json()["code"] == "line1"
    tid = t.json()["id"]
    assert _post("/api/piecework/teams", owner, {"code": "line1", "name": "Dup"}, "pwtm1").status_code == 409  # dup code
    # code immutable on patch; rule editable
    patched = _patch(f"/api/piecework/teams/{tid}", owner, {"code": "other", "allocation_method": "hours_weighted"}, "pwtm1")
    assert patched.status_code == 200 and patched.json()["code"] == "line1" and patched.json()["allocation_method"] == "hours_weighted"
    # add + end a member
    emp = str(uuid.uuid4())
    m = _post(f"/api/piecework/teams/{tid}/members", owner, {"employee_id": emp, "effective_from": "2025-01-01"}, "pwtm1")
    assert m.status_code == 201
    ended = _patch(f"/api/piecework/teams/members/{m.json()['id']}", owner, {"effective_to": "2025-06-30"}, "pwtm1")
    assert ended.status_code == 200 and ended.json()["effective_to"] == "2025-06-30"
    assert len(_get("/api/piecework/teams", owner, "pwtm1").json()[0]["members"]) == 1
    # team production idempotent
    p = _post("/api/piecework/team-production", owner, {"team_id": tid, "operation_code": "stitch", "quantity": "300", "work_date": "2025-07-10", "source_key": "tp-1"}, "pwtm1")
    assert p.status_code == 201
    replay = _post("/api/piecework/team-production", owner, {"team_id": tid, "operation_code": "stitch", "quantity": "300", "work_date": "2025-07-10", "source_key": "tp-1"}, "pwtm1")
    assert replay.json()["id"] == p.json()["id"]  # idempotent
    assert _delete(f"/api/piecework/team-production/{p.json()['id']}", owner, "pwtm1").status_code == 204
    assert _delete(f"/api/piecework/team-production/{uuid.uuid4()}", owner, "pwtm1").status_code == 404


def test_team_read_perm_required(synced, provision):
    provision(slug="pwtm2", modules=("piecework",))
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwtm2")
    with tenant_context(tenant):
        u = users.create_user("u@pwtm2.test", tenant, password="change-me-now")
        iam.set_user_roles(u.id, [])
        tok = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/piecework/teams", tok, "pwtm2").status_code == 403


def test_production_delete_and_missing_404(synced, provision):
    import uuid
    owner = _owner(provision, "pwa4")
    _post("/api/piecework/operations", owner, {"code": "stitch", "name": "S", "rate": "5", "effective_from": "2025-01-01"}, "pwa4")
    emp = str(uuid.uuid4())
    pid = _post("/api/piecework/production", owner, {"employee_id": emp, "operation_code": "stitch", "quantity": "3", "work_date": "2025-07-01"}, "pwa4").json()["id"]
    assert _delete(f"/api/piecework/production/{pid}", owner, "pwa4").status_code == 204
    assert _delete(f"/api/piecework/production/{uuid.uuid4()}", owner, "pwa4").status_code == 404

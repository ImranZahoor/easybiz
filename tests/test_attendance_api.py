import json
import uuid

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.attendance.models import Device, Punch


def _owner(provision, slug):
    provision(slug=slug, modules=("attendance",))
    return Client().post("/api/auth/login",
                         data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = json.dumps(body)
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return encode_tenant_token(u.id, tenant.schema_name)


def test_device_create_and_list(synced, provision):
    token = _owner(provision, "aa1")
    r = _req("post", "/api/attendance/devices", token, "aa1", {"code": "d1", "name": "Door", "kind": "biometric"})
    assert r.status_code == 201
    rows = _req("get", "/api/attendance/devices", token, "aa1").json()
    assert len(rows) == 1 and rows[0]["code"] == "d1" and rows[0]["has_key"] is False


def test_issue_key_returns_secret(synced, provision):
    token = _owner(provision, "aa2")
    tenant = Tenant.objects.get(slug="aa2")
    with tenant_context(tenant):
        dev = Device.objects.create(code="d1", name="D", kind="api")
    r = _req("post", f"/api/attendance/devices/{dev.id}/issue-key", token, "aa2")
    assert r.status_code == 200 and r.json()["secret"].count(".") == 1


def test_unmatched_punches_listed(synced, provision):
    token = _owner(provision, "aa3")
    tenant = Tenant.objects.get(slug="aa3")
    with tenant_context(tenant):
        from datetime import datetime, timezone
        Punch.objects.create(device_id=uuid.uuid4(), employee_ref="?", punched_at=datetime(2026, 11, 2, 9, tzinfo=timezone.utc),
                             direction="in", source_key="k1")
    rows = _req("get", "/api/attendance/punches/unmatched", token, "aa3").json()
    assert len(rows) == 1 and rows[0]["employee_id"] is None


def test_punches_list(synced, provision):
    token = _owner(provision, "aa5")
    tenant = Tenant.objects.get(slug="aa5")
    emp = uuid.uuid4()
    with tenant_context(tenant):
        from datetime import datetime, timezone
        Punch.objects.create(device_id=uuid.uuid4(), employee_ref="B-1", employee_id=emp,
                             punched_at=datetime(2026, 11, 2, 9, tzinfo=timezone.utc), direction="in", source_key="p1")
    rows = _req("get", f"/api/attendance/punches?employee_id={emp}", token, "aa5").json()
    assert len(rows) == 1 and rows[0]["employee_id"] == str(emp)


def test_days_list_requires_permission(synced, provision):
    _owner(provision, "aa4")
    tenant = Tenant.objects.get(slug="aa4")
    tok = _token(tenant, "limited@aa4.test", [])
    r = _req("get", "/api/attendance/days?start=2026-11-01&end=2026-11-30", tok, "aa4")
    assert r.status_code == 403

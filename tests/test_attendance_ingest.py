import json
import uuid

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.modules.attendance import commands
from easybiz.modules.attendance.models import Device, EmployeeBadge, Punch

ADMIN_PERMS = {"attendance.punch.ingest"}


def _setup(slug):
    tenant = Tenant.objects.get(slug=slug)
    with tenant_context(tenant):
        actor = users.create_user(f"a@{slug}.test", tenant, password="change-me-now")
        device = Device.objects.create(code="dev1", name="Door", kind="biometric")
        _key, secret = commands.issue_device_key(device, tenant=tenant, actor_id=actor.id, actor_perms=ADMIN_PERMS)
        emp = uuid.uuid4()
        EmployeeBadge.objects.create(employee_id=emp, badge="B-1", device_id=None)
    return secret, emp


def _post(slug, secret, items):
    return Client().post("/api/attendance/punches", data=json.dumps(items), content_type="application/json",
                         HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"ApiKey {secret}")


def _punch(ref, ts, direction, source_key):
    return {"employee_ref": ref, "punched_at": ts, "direction": direction, "source_key": source_key}


def test_ingest_creates_and_resolves_employee(synced, provision):
    provision(slug="ig1", modules=("attendance",))
    secret, emp = _setup("ig1")
    r = _post("ig1", secret, [_punch("B-1", "2026-11-02T09:00:00+00:00", "in", "k1")])
    assert r.status_code == 200 and r.json()["ingested"] == 1
    with tenant_context(Tenant.objects.get(slug="ig1")):
        p = Punch.objects.get(source_key="k1")
        assert p.employee_id == emp


def test_ingest_idempotent_on_source_key(synced, provision):
    provision(slug="ig2", modules=("attendance",))
    secret, _emp = _setup("ig2")
    batch = [_punch("B-1", "2026-11-02T09:00:00+00:00", "in", "k1")]
    _post("ig2", secret, batch)
    r = _post("ig2", secret, batch)  # re-send
    assert r.status_code == 200 and r.json()["ingested"] == 0
    with tenant_context(Tenant.objects.get(slug="ig2")):
        assert Punch.objects.filter(source_key="k1").count() == 1


def test_unknown_ref_stored_unmatched(synced, provision):
    provision(slug="ig3", modules=("attendance",))
    secret, _emp = _setup("ig3")
    _post("ig3", secret, [_punch("UNKNOWN", "2026-11-02T09:00:00+00:00", "in", "k9")])
    with tenant_context(Tenant.objects.get(slug="ig3")):
        assert Punch.objects.get(source_key="k9").employee_id is None


def test_ingest_requires_device_key(synced, provision):
    provision(slug="ig4", modules=("attendance",))
    _setup("ig4")
    r = _post("ig4", "bogus.secret", [_punch("B-1", "2026-11-02T09:00:00+00:00", "in", "k1")])
    assert r.status_code == 401

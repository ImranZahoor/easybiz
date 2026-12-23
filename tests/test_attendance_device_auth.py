from types import SimpleNamespace

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from easybiz.modules.attendance import commands
from easybiz.modules.attendance.auth import DeviceApiKeyAuth
from easybiz.modules.attendance.models import Device

ADMIN_PERMS = {"attendance.punch.ingest"}


def _request(secret):
    return SimpleNamespace(headers={"Authorization": f"ApiKey {secret}"})


def _device_and_key(tenant, actor_id, code="dev1"):
    device = Device.objects.create(code=code, name="Door", kind="biometric")
    key, secret = commands.issue_device_key(device, tenant=tenant, actor_id=actor_id, actor_perms=ADMIN_PERMS)
    return device, key, secret


def test_valid_device_key_authenticates(synced, provision):
    tenant = provision(slug="da1", modules=("attendance",))
    with tenant_context(tenant):
        actor = users.create_user("admin@da1.test", tenant, password="change-me-now")
        device, key, secret = _device_and_key(tenant, actor.id)
        device.refresh_from_db()
        assert device.api_key_id == key.id
        principal = DeviceApiKeyAuth()(_request(secret))
        assert principal is not None and principal.device_id == device.id


def test_revoked_key_rejected(synced, provision):
    tenant = provision(slug="da2", modules=("attendance",))
    with tenant_context(tenant):
        actor = users.create_user("admin@da2.test", tenant, password="change-me-now")
        device, key, secret = _device_and_key(tenant, actor.id)
        commands.revoke_device_key(device, actor_id=actor.id)
        assert DeviceApiKeyAuth()(_request(secret)) is None


def test_key_without_ingest_perm_rejected(synced, provision):
    tenant = provision(slug="da3", modules=("attendance",))
    with tenant_context(tenant):
        actor = users.create_user("admin@da3.test", tenant, password="change-me-now")
        # a key carrying some other grantable perm, not punch.ingest
        key, secret = iam.create_api_key(tenant, name="other", permissions=["attendance.day.read"],
                                         creator_id=actor.id, creator_perms={"attendance.day.read"}, scope="read")
        Device.objects.create(code="dev9", name="D", kind="api", api_key_id=key.id)
        assert DeviceApiKeyAuth()(_request(secret)) is None


def test_auth_exposes_permission_attribute():
    assert DeviceApiKeyAuth().permission == "attendance.punch.ingest"


def test_reissue_revokes_previous_key(synced, provision):
    tenant = provision(slug="da4", modules=("attendance",))
    with tenant_context(tenant):
        actor = users.create_user("admin@da4.test", tenant, password="change-me-now")
        device, key1, secret1 = _device_and_key(tenant, actor.id)
        commands.issue_device_key(device, tenant=tenant, actor_id=actor.id, actor_perms=ADMIN_PERMS)  # rotate
        key1.refresh_from_db()
        assert key1.revoked_at is not None                       # old key revoked
        assert DeviceApiKeyAuth()(_request(secret1)) is None     # and no longer usable

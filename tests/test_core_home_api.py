from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.iam.models import ApiKey
from easybiz.core.kernel.registry import registry
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users.models import Membership
from tests.test_core_modules_api import _get
from tests.test_core_roles_write_api import _limited_token


def _owner_token(provision, slug, modules=()):
    provision(slug=slug, modules=modules)
    r = Client().post(
        "/api/auth/login",
        data={"email": f"owner@{slug}.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )
    return r.json()["access_token"]


def test_home_admin_sees_all_fields(synced, provision):
    token = _owner_token(provision, "home1", modules=("demo",))
    tenant = Tenant.objects.get(slug="home1")
    Client().post(
        "/api/core/apikeys",
        data={"name": "ci"},
        content_type="application/json",
        HTTP_HOST="home1.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )
    body = _get("/api/core/home", token, "home1").json()

    with tenant_context(tenant):
        assert body["users_count"] == Membership.objects.filter(
            tenant=tenant, is_active=True
        ).count()
        assert body["apikeys_count"] == ApiKey.objects.count()
    assert body["apikeys_count"] >= 1
    assert 0 < body["modules_enabled"] <= body["modules_total"]
    assert body["modules_total"] == len(registry.module_ids())
    assert body["recent_activity"]  # the apikey creation above was audited


def test_home_plain_user_sees_nothing_sensitive(synced, provision):
    tenant = provision(slug="home2")
    token = _limited_token(tenant, [])
    body = _get("/api/core/home", token, "home2").json()

    assert body["users_count"] is None
    assert body["apikeys_count"] is None
    assert body["recent_activity"] == []
    assert body["modules_total"] == len(registry.module_ids())
    assert body["modules_enabled"] >= 0

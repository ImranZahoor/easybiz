from datetime import timedelta

from cryptography.fernet import Fernet
from django.core import mail
from django.test import Client, override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import password_reset, refresh
from easybiz.core.users.models import User

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


def _forgot(email, slug):
    return Client().post(
        "/api/auth/password/forgot",
        data={"email": email},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )


def _reset(token, new_password, slug):
    return Client().post(
        "/api/auth/password/reset",
        data={"token": token, "new_password": new_password},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )


def _login(email, password, slug):
    return Client().post(
        "/api/auth/login",
        data={"email": email, "password": password},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )


def _enable_email(tenant):
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_forgot_enqueues_reset_email(synced, provision):
    from easybiz.core.notifications.models import Delivery
    from easybiz.core.notifications.service import process_due_deliveries

    provision(slug="pr1")
    tenant = Tenant.objects.get(slug="pr1")
    _enable_email(tenant)
    mail.outbox = []
    assert _forgot("owner@pr1.test", "pr1").status_code == 204
    with tenant_context(tenant):
        assert Delivery.objects.filter(channel="email").count() == 1
        process_due_deliveries()
    assert len(mail.outbox) == 1 and "reset-password?token=" in mail.outbox[0].body


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_forgot_unknown_enqueues_nothing(synced, provision):
    from easybiz.core.notifications.models import Delivery

    provision(slug="pr2")
    tenant = Tenant.objects.get(slug="pr2")
    _enable_email(tenant)
    mail.outbox = []
    assert _forgot("nobody@pr2.test", "pr2").status_code == 204
    with tenant_context(tenant):
        assert Delivery.objects.filter(channel="email").count() == 0
    assert mail.outbox == []


def test_reset_sets_password_and_allows_login(synced, provision):
    provision(slug="pr3")
    tenant = Tenant.objects.get(slug="pr3")
    with tenant_context(tenant):
        user = User.objects.get(email="owner@pr3.test")
        raw, _ = password_reset.mint_reset(user)
    assert _reset(raw, "brand-new-pass-123", "pr3").status_code == 204
    assert _login("owner@pr3.test", "brand-new-pass-123", "pr3").status_code == 200
    with tenant_context(tenant):
        user.refresh_from_db()
        assert user.email_verified_at is not None


def test_reset_is_single_use(synced, provision):
    provision(slug="pr4")
    tenant = Tenant.objects.get(slug="pr4")
    with tenant_context(tenant):
        raw, _ = password_reset.mint_reset(User.objects.get(email="owner@pr4.test"))
    assert _reset(raw, "brand-new-pass-123", "pr4").status_code == 204
    assert _reset(raw, "another-pass-456", "pr4").status_code == 400


def test_reset_expired_and_wrong_token(synced, provision):
    provision(slug="pr5")
    tenant = Tenant.objects.get(slug="pr5")
    with tenant_context(tenant):
        raw_expired, _ = password_reset.mint_reset(
            User.objects.get(email="owner@pr5.test"), ttl=timedelta(seconds=-1)
        )
    assert _reset(raw_expired, "brand-new-pass-123", "pr5").status_code == 400
    assert _reset("garbage-token", "brand-new-pass-123", "pr5").status_code == 400


def test_reset_revokes_sessions(synced, provision):
    provision(slug="pr6")
    tenant = Tenant.objects.get(slug="pr6")
    with tenant_context(tenant):
        user = User.objects.get(email="owner@pr6.test")
        refresh.issue(user, tenant)
        assert len(refresh.active_sessions(user)) == 1
        raw, _ = password_reset.mint_reset(user)
    assert _reset(raw, "brand-new-pass-123", "pr6").status_code == 204
    with tenant_context(tenant):
        assert refresh.active_sessions(user) == [] or len(refresh.active_sessions(user)) == 0


def test_weak_password_rejected(synced, provision):
    provision(slug="pr7")
    tenant = Tenant.objects.get(slug="pr7")
    with tenant_context(tenant):
        raw, _ = password_reset.mint_reset(User.objects.get(email="owner@pr7.test"))
    assert _reset(raw, "short", "pr7").status_code == 422

from cryptography.fernet import Fernet
from django.core import mail
from django.test import Client, override_settings
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.notifications import commands
from easybiz.core.users import email_verification, service as users

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


def _user(tenant, email):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
    return u, encode_tenant_token(u.id, tenant.schema_name)


def _me(token, slug):
    return Client().get(
        "/api/auth/me", HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}"
    )


def _verify(token_raw, slug):
    return Client().post(
        "/api/auth/email/verify",
        data={"token": token_raw},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )


def _resend(token, slug):
    return Client().post(
        "/api/auth/email/resend",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def _enable_email(tenant):
    with tenant_context(tenant):
        commands.set_channel_config(
            "email",
            is_enabled=True,
            config={"host": "smtp", "port": 25, "from_addr": "a@b.c"},
            secret="pw",
        )


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_resend_sends_verification_email(synced, provision):
    tenant = provision(slug="ev1")
    _enable_email(tenant)
    _, token = _user(tenant, "a@ev1.test")
    mail.outbox = []
    assert _resend(token, "ev1").status_code == 204
    assert len(mail.outbox) == 1 and "verify-email?token=" in mail.outbox[0].body


def test_verify_flips_me_email_verified(synced, provision):
    tenant = provision(slug="ev2")
    user, token = _user(tenant, "a@ev2.test")
    assert _me(token, "ev2").json()["email_verified"] is False
    with tenant_context(tenant):
        raw, _ = email_verification.mint_verification(user)
    assert _verify(raw, "ev2").status_code == 204
    assert _me(token, "ev2").json()["email_verified"] is True


def test_verify_invalid_token_is_400(synced, provision):
    tenant = provision(slug="ev3")
    _user(tenant, "a@ev3.test")
    assert _verify("garbage-token", "ev3").status_code == 400

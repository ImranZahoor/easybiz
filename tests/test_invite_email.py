from cryptography.fernet import Fernet
from django.core import mail
from django.test import Client, override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.tenancy.models import Tenant

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


def _owner(provision, slug):
    provision(slug=slug)
    return (
        Client()
        .post(
            "/api/auth/login",
            data={"email": f"owner@{slug}.test", "password": "change-me-now"},
            content_type="application/json",
            HTTP_HOST=f"{slug}.localhost",
        )
        .json()["access_token"]
    )


def _post(path, token, body, slug):
    return Client().post(
        path,
        data=body,
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_invite_emails_new_user(synced, provision):
    token = _owner(provision, "iv1")
    tenant = Tenant.objects.get(slug="iv1")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
    mail.outbox = []
    r = _post("/api/core/users", token, {"email": "new@iv1.test", "roles": []}, "iv1")
    assert r.status_code == 201 and r.json()["invite"]["url"]
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["new@iv1.test"]


@override_settings(EMAIL_BACKEND=LOCMEM)
def test_invite_without_email_config_still_creates(synced, provision):
    token = _owner(provision, "iv2")
    mail.outbox = []
    r = _post("/api/core/users", token, {"email": "new@iv2.test", "roles": []}, "iv2")
    assert r.status_code == 201 and r.json()["invite"]["url"]
    assert mail.outbox == []

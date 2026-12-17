from cryptography.fernet import Fernet
from django.core import mail
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.notifications.channels import EmailChannel, LogChannel
from easybiz.core.notifications.service import send_system

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_email_channel_sends_when_configured(synced, provision):
    tenant = provision(slug="ec1")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        mail.outbox = []
        res = EmailChannel().deliver(target="x@y.z", subject="S", body="B", data={})
        assert res.ok
        assert len(mail.outbox) == 1
        assert mail.outbox[0].to == ["x@y.z"] and mail.outbox[0].subject == "S"


@override_settings(EMAIL_BACKEND=LOCMEM)
def test_email_channel_not_configured(synced, provision):
    tenant = provision(slug="ec2")
    with tenant_context(tenant):
        mail.outbox = []
        res = EmailChannel().deliver(target="x@y.z", subject="S", body="B", data={})
        assert not res.ok
        assert mail.outbox == []


def test_log_channel_ok():
    assert LogChannel().deliver(target="x", subject="s", body="b", data={}).ok


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EASYBIZ_EMAIL_TIMEOUT=7)
def test_email_channel_passes_bounded_timeout(synced, provision, monkeypatch):
    captured = {}

    def fake_get_connection(**kwargs):
        captured.update(kwargs)
        from django.core.mail import get_connection as real

        return real(backend=LOCMEM)

    monkeypatch.setattr("easybiz.core.notifications.channels.get_connection", fake_get_connection)
    tenant = provision(slug="ec4")
    with tenant_context(tenant):
        commands.set_channel_config("email", is_enabled=True, config={"host": "smtp", "port": 25}, secret="pw")
        mail.outbox = []
        EmailChannel().deliver(target="x@y.z", subject="S", body="B", data={})
        assert captured.get("timeout") == 7


@override_settings(
    EMAIL_BACKEND=LOCMEM,
    EASYBIZ_PLATFORM_EMAIL={
        "host": "smtp",
        "port": 25,
        "username": "",
        "password": "",
        "use_tls": False,
        "from_addr": "sys@easybiz",
    },
)
def test_send_system_uses_platform_email(synced, provision):
    tenant = provision(slug="ec3")
    with tenant_context(tenant):
        mail.outbox = []
        res = send_system("x@y.z", "core.role_changed", {})
        assert res.ok
        assert len(mail.outbox) == 1 and mail.outbox[0].to == ["x@y.z"]

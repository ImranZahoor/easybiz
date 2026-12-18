from cryptography.fernet import Fernet
from django.core import mail
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.notifications.service import send_tenant

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_send_tenant_sends_via_tenant_email(synced, provision):
    tenant = provision(slug="st1")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        mail.outbox = []
        res = send_tenant("x@y.z", "core.invite", {"url": "U", "target": "Acme"})
        assert res.ok
        assert len(mail.outbox) == 1
        assert mail.outbox[0].to == ["x@y.z"] and "U" in mail.outbox[0].body


@override_settings(EMAIL_BACKEND=LOCMEM)
def test_send_tenant_not_configured(synced, provision):
    tenant = provision(slug="st2")
    with tenant_context(tenant):
        mail.outbox = []
        res = send_tenant("x@y.z", "core.invite", {"url": "U", "target": "Acme"})
        assert not res.ok
        assert mail.outbox == []


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_send_tenant_sends_html_when_template_has_html(synced, provision):
    tenant = provision(slug="st3")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        commands.set_template("core.invite", "email", "S", "plain {{ url }}", html_body="<b>{{ url }}</b>")
        mail.outbox = []
        res = send_tenant("x@y.z", "core.invite", {"url": "U", "target": "Acme"})
        assert res.ok
        assert mail.outbox[0].alternatives == [("<b>U</b>", "text/html")]

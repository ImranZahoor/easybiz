from cryptography.fernet import Fernet
from django.core import mail
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.notifications.channels import EmailChannel
from easybiz.core.notifications.models import Delivery
from easybiz.core.notifications.service import notify, process_due_deliveries
from easybiz.core.users import service as users

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


def _email_user(tenant, email):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        commands.set_user_preferences(u.id, [("*", ["in_app", "email"])])
    return u


def _enable_email(tenant):
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_notify_stores_html_in_payload(synced, provision):
    tenant = provision(slug="html1")
    _enable_email(tenant)
    u = _email_user(tenant, "a@html1.test")
    with tenant_context(tenant):
        commands.set_template("core.invite", "email", "S", "t", html_body="<i>{{ url }}</i>")
        notify([u.id], "core.invite", {"url": "X"})
        assert Delivery.objects.get(channel="email").payload["html"] == "<i>X</i>"


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_email_channel_attaches_html_alternative(synced, provision):
    tenant = provision(slug="html2")
    _enable_email(tenant)
    with tenant_context(tenant):
        mail.outbox = []
        res = EmailChannel().deliver(target="x@y.z", subject="S", body="plain", data={}, html="<b>hi</b>")
        assert res.ok
        assert mail.outbox[0].alternatives == [("<b>hi</b>", "text/html")]


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_email_channel_no_html_no_alternative(synced, provision):
    tenant = provision(slug="html3")
    _enable_email(tenant)
    with tenant_context(tenant):
        mail.outbox = []
        EmailChannel().deliver(target="x@y.z", subject="S", body="plain", data={}, html="")
        assert mail.outbox[0].alternatives == []


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_worker_sends_html_from_payload(synced, provision):
    tenant = provision(slug="html4")
    _enable_email(tenant)
    u = _email_user(tenant, "a@html4.test")
    with tenant_context(tenant):
        commands.set_template("core.invite", "email", "S", "t", html_body="<u>{{ url }}</u>")
        mail.outbox = []
        notify([u.id], "core.invite", {"url": "Z"})
        process_due_deliveries()
    assert mail.outbox[0].alternatives == [("<u>Z</u>", "text/html")]

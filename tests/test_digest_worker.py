from datetime import timedelta

from cryptography.fernet import Fernet
from django.core import mail
from django.test import override_settings
from django.utils import timezone
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.notifications.models import Delivery
from easybiz.core.notifications.service import process_due_deliveries

_KEY = Fernet.generate_key().decode()
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


def _digest_delivery(key, subject, **over):
    past = timezone.now() - timedelta(minutes=1)
    defaults = dict(
        channel="email",
        target="x@y.z",
        status="pending",
        digest_key=key,
        scheduled_for=past,
        payload={"subject": subject, "body": subject, "data": {}},
    )
    defaults.update(over)
    return Delivery.objects.create(**defaults)


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_group_coalesces_into_one_email(synced, provision):
    tenant = provision(slug="dw1")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        _digest_delivery("u:k:email:w", "First")
        _digest_delivery("u:k:email:w", "Second")
        mail.outbox = []
        process_due_deliveries()
        assert len(mail.outbox) == 1
        assert "First" in mail.outbox[0].body and "Second" in mail.outbox[0].body
        assert list(Delivery.objects.values_list("status", flat=True)) == ["sent", "sent"]


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_rerun_does_not_resend_a_sent_group(synced, provision):
    tenant = provision(slug="dw4")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        _digest_delivery("u:k:email:w", "One")
        _digest_delivery("u:k:email:w", "Two")
        mail.outbox = []
        process_due_deliveries()
        process_due_deliveries()
        assert len(mail.outbox) == 1


@override_settings(EMAIL_BACKEND=LOCMEM, EASYBIZ_NOTIF_MAX_ATTEMPTS=5)
def test_group_failure_retries_whole_group_no_partial(synced, provision):
    tenant = provision(slug="dw2")
    with tenant_context(tenant):
        # email not configured → EmailChannel returns ok=False for the whole group
        _digest_delivery("u:k:email:w", "A")
        _digest_delivery("u:k:email:w", "B")
        mail.outbox = []
        process_due_deliveries()
        assert mail.outbox == []
        rows = list(Delivery.objects.all())
        assert all(r.status == "pending" and r.attempts == 1 for r in rows)


def test_future_window_not_processed(synced, provision):
    tenant = provision(slug="dw3")
    with tenant_context(tenant):
        future = timezone.now() + timedelta(hours=1)
        _digest_delivery("u:k:email:w", "later", scheduled_for=future)
        process_due_deliveries()
        assert Delivery.objects.get().status == "pending"

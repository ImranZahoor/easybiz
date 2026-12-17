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


def _delivery(**over):
    defaults = dict(
        channel="email",
        target="x@y.z",
        status="pending",
        payload={"subject": "S", "body": "B", "data": {}},
    )
    defaults.update(over)
    return Delivery.objects.create(**defaults)


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM)
def test_sends_pending_email(synced, provision):
    tenant = provision(slug="rn1")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        d = _delivery()
        mail.outbox = []
        process_due_deliveries()
        d.refresh_from_db()
        assert d.status == "sent" and d.sent_at is not None
        assert len(mail.outbox) == 1


@override_settings(EMAIL_BACKEND=LOCMEM, EASYBIZ_NOTIF_MAX_ATTEMPTS=1)
def test_failure_goes_dead_after_max(synced, provision):
    tenant = provision(slug="rn2")
    with tenant_context(tenant):
        d = _delivery()  # email not configured → EmailChannel returns ok=False
        process_due_deliveries()
        d.refresh_from_db()
        assert d.status == "dead" and d.attempts == 1 and d.last_error


@override_settings(EMAIL_BACKEND=LOCMEM, EASYBIZ_NOTIF_MAX_ATTEMPTS=5)
def test_failure_retries_with_backoff(synced, provision):
    tenant = provision(slug="rn3")
    with tenant_context(tenant):
        d = _delivery()
        before = d.next_attempt_at
        process_due_deliveries()
        d.refresh_from_db()
        assert d.status == "pending" and d.attempts == 1
        assert d.next_attempt_at > before


def test_scheduled_future_not_processed(synced, provision):
    tenant = provision(slug="rn4")
    with tenant_context(tenant):
        d = _delivery(status="scheduled", scheduled_for=timezone.now() + timedelta(hours=1))
        process_due_deliveries()
        d.refresh_from_db()
        assert d.status == "scheduled"


class _Boom:
    key = "boom"

    def deliver(self, **kwargs):
        raise RuntimeError("kaboom")


@override_settings(EASYBIZ_SECRET_KEY=_KEY, EMAIL_BACKEND=LOCMEM, EASYBIZ_NOTIF_MAX_ATTEMPTS=5)
def test_one_failing_delivery_does_not_roll_back_others(synced, provision):
    from easybiz.core.kernel import extensions

    tenant = provision(slug="rn6")
    extensions.register("core.notification_channels", _Boom(), "core")
    with tenant_context(tenant):
        commands.set_channel_config(
            "email", is_enabled=True, config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw"
        )
        ok = _delivery(channel="email")
        boom = _delivery(channel="boom")
        mail.outbox = []
        process_due_deliveries()
        ok.refresh_from_db()
        boom.refresh_from_db()
        assert ok.status == "sent"  # committed, not rolled back by the sibling failure
        assert boom.status == "pending" and boom.attempts == 1  # raising channel = recorded failure
        assert len(mail.outbox) == 1


def test_unknown_channel_dead(synced, provision):
    tenant = provision(slug="rn5")
    with tenant_context(tenant):
        d = _delivery(channel="bogus")
        process_due_deliveries()
        d.refresh_from_db()
        assert d.status == "dead"

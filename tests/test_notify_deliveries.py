from datetime import timedelta

from cryptography.fernet import Fernet
from django.test import override_settings
from django.utils import timezone
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands
from easybiz.core.notifications.kinds import NotificationKind, register_kind
from easybiz.core.notifications.models import Delivery, Notification
from easybiz.core.notifications.service import notify
from easybiz.core.users import service as users

_KEY = Fernet.generate_key().decode()


def _register_multi():
    register_kind(
        NotificationKind(
            key="test.multi",
            title_template="Hi {{ n }}",
            allowed_channels=frozenset({"in_app", "email"}),
            default_channels=frozenset({"in_app", "email"}),
        )
    )


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_notify_creates_email_delivery_when_enabled(synced, provision):
    tenant = provision(slug="nd1")
    _register_multi()
    with tenant_context(tenant):
        u = users.create_user("e@nd1.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={"host": "x"}, secret="pw")
        created = notify([u.id], "test.multi", {"n": "A"})
        assert len(created) == 1
        d = Delivery.objects.get(channel="email")
        assert d.target == "e@nd1.test"
        assert d.status == "pending"
        assert d.payload["subject"] == "Hi A"


def test_no_email_delivery_when_disabled(synced, provision):
    tenant = provision(slug="nd2")
    _register_multi()
    with tenant_context(tenant):
        u = users.create_user("e@nd2.test", tenant, password="change-me-now")
        notify([u.id], "test.multi", {"n": "A"})
        assert Delivery.objects.filter(channel="email").count() == 0
        assert Notification.objects.count() == 1


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_mandatory_channel_included_even_if_not_default(synced, provision):
    tenant = provision(slug="nd4")
    register_kind(
        NotificationKind(
            key="test.mand",
            title_template="x",
            allowed_channels=frozenset({"in_app", "email"}),
            default_channels=frozenset({"in_app"}),
            mandatory_channels=frozenset({"email"}),
        )
    )
    with tenant_context(tenant):
        u = users.create_user("m@nd4.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        notify([u.id], "test.mand", {})
        assert Delivery.objects.filter(channel="email").count() == 1


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_notify_resolves_per_recipient(synced, provision):
    tenant = provision(slug="nd5")
    _register_multi()
    with tenant_context(tenant):
        a = users.create_user("a@nd5.test", tenant, password="change-me-now")
        b = users.create_user("b@nd5.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        commands.set_user_preferences(a.id, [("*", ["in_app"])])
        commands.set_user_preferences(b.id, [("*", ["in_app", "email"])])
        notify([a.id, b.id], "test.multi", {"n": "x"})
        assert Delivery.objects.filter(channel="email", target="a@nd5.test").count() == 0
        assert Delivery.objects.filter(channel="email", target="b@nd5.test").count() == 1
        assert Notification.objects.filter(user_id=a.id).count() == 1
        assert Notification.objects.filter(user_id=b.id).count() == 1


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_digestable_kind_stamps_window_key(synced, provision):
    tenant = provision(slug="nd6")
    register_kind(
        NotificationKind(
            key="test.digestable",
            title_template="t",
            allowed_channels=frozenset({"email"}),
            default_channels=frozenset({"email"}),
            digestable=True,
        )
    )
    with tenant_context(tenant):
        u = users.create_user("d@nd6.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        commands.set_user_preferences(u.id, [("*", ["email"], "hourly")])
        notify([u.id], "test.digestable", {})
        notify([u.id], "test.digestable", {})
        rows = list(Delivery.objects.filter(channel="email"))
        assert len(rows) == 2
        assert rows[0].digest_key and rows[0].digest_key == rows[1].digest_key
        assert all(r.scheduled_for is not None for r in rows)


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_immediate_cadence_is_not_digested(synced, provision):
    tenant = provision(slug="nd7")
    _register_multi()
    with tenant_context(tenant):
        u = users.create_user("d@nd7.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        notify([u.id], "test.multi", {"n": "x"})
        d = Delivery.objects.get(channel="email")
        assert d.digest_key is None and d.status == "pending"


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_schedule_at_marks_scheduled(synced, provision):
    tenant = provision(slug="nd3")
    _register_multi()
    future = timezone.now() + timedelta(hours=1)
    with tenant_context(tenant):
        u = users.create_user("e@nd3.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        notify([u.id], "test.multi", {"n": "A"}, schedule_at=future)
        d = Delivery.objects.get(channel="email")
        assert d.status == "scheduled"
        assert d.scheduled_for is not None

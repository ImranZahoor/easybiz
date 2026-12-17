import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.kernel import extensions
from easybiz.core.notifications.kinds import KindError, NotificationKind, register_kind
from easybiz.core.notifications.models import Notification
from easybiz.core.notifications.service import notify


def test_notify_creates_inapp_rows(synced, db_tenant):
    with tenant_context(db_tenant):
        u1, u2 = uuid.uuid4(), uuid.uuid4()
        rows = notify([u1, u2], "core.role_changed", {"role": "Manager"})
        assert len(rows) == 2
        got = Notification.objects.filter(user_id=u1).first()
        assert got.title == "Your access was updated"
        assert got.read_at is None


def test_notify_does_not_double_escape(synced, db_tenant):
    register_kind(NotificationKind(key="test.amp", title_template="Role {{ role }}"))
    with tenant_context(db_tenant):
        rows = notify([uuid.uuid4()], "test.amp", {"role": "A & B"})
        assert rows[0].title == "Role A & B"


def test_notify_unknown_kind_raises(synced, db_tenant):
    with tenant_context(db_tenant):
        with pytest.raises(KindError):
            notify([uuid.uuid4()], "nope", {})


def test_notify_empty_recipients_noop(synced, db_tenant):
    with tenant_context(db_tenant):
        assert notify([], "core.role_changed", {}) == []
        assert Notification.objects.count() == 0


def test_inapp_channel_registered(synced, db_tenant):
    with tenant_context(db_tenant):
        assert "in_app" in {c.key for c in extensions.contributors("core.notification_channels")}


def test_notify_without_inapp_channel_creates_nothing(synced, db_tenant):
    register_kind(
        NotificationKind(
            key="test.email_only",
            title_template="x",
            allowed_channels=frozenset({"email"}),
            default_channels=frozenset({"email"}),
        )
    )
    with tenant_context(db_tenant):
        assert notify([uuid.uuid4()], "test.email_only", {}) == []
        assert Notification.objects.count() == 0

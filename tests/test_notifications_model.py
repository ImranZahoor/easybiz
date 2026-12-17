import uuid

from django_tenants.utils import tenant_context


def test_notification_row_roundtrip(synced, db_tenant):
    from easybiz.core.notifications.models import Notification

    with tenant_context(db_tenant):
        n = Notification.objects.create(user_id=uuid.uuid4(), kind="core.role_changed", title="x")
        n.refresh_from_db()
        assert n.read_at is None
        assert n.data == {}
        assert n.body == ""

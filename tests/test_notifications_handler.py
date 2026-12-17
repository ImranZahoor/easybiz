import uuid

from django_tenants.utils import tenant_context

from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam.models import Role, UserRole
from easybiz.core.notifications.models import Notification


def _seed_role_holder(name: str):
    role = Role.objects.create(name=name)
    user_id = uuid.uuid4()
    UserRole.objects.create(user_id=user_id, role=role)
    return user_id


def test_role_changed_notifies_holders(synced, db_tenant):
    with tenant_context(db_tenant):
        user_id = _seed_role_holder("Manager")
        OutboxEvent.objects.create(
            name="core.role.changed", producer="core", payload={"role": "Manager"}
        )
        events.dispatch_pending()
        assert Notification.objects.filter(user_id=user_id, kind="core.role_changed").count() == 1


def test_role_changed_notifies_named_user(synced, db_tenant):
    with tenant_context(db_tenant):
        user_id = uuid.uuid4()
        OutboxEvent.objects.create(
            name="core.role.changed", producer="core", payload={"user": str(user_id)}
        )
        events.dispatch_pending()
        assert Notification.objects.filter(user_id=user_id, kind="core.role_changed").count() == 1


def test_redispatch_is_idempotent(synced, db_tenant):
    with tenant_context(db_tenant):
        user_id = _seed_role_holder("Lead")
        ev = OutboxEvent.objects.create(
            name="core.role.changed", producer="core", payload={"role": "Lead"}
        )
        events.dispatch_pending()
        ev.refresh_from_db()
        ev.status = OutboxEvent.PENDING
        ev.save(update_fields=["status"])
        events.dispatch_pending()
        assert Notification.objects.filter(user_id=user_id, kind="core.role_changed").count() == 1

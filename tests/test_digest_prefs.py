import uuid

from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands, queries
from easybiz.core.notifications.kinds import get_kind


def test_default_cadence_is_immediate(synced, db_tenant):
    with tenant_context(db_tenant):
        assert queries.effective_cadence(uuid.uuid4(), "core.role_changed") == "immediate"


def test_user_default_cadence(synced, db_tenant):
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(u, [("*", ["in_app"], "hourly")])
        assert queries.effective_cadence(u, "core.role_changed") == "hourly"


def test_per_kind_cadence_overrides_default(synced, db_tenant):
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(
            u, [("*", ["in_app"], "hourly"), ("core.role_changed", ["in_app"], "daily")]
        )
        assert queries.effective_cadence(u, "core.role_changed") == "daily"


def test_core_role_changed_is_digestable(synced, db_tenant):
    assert get_kind("core.role_changed").digestable is True

import uuid

from cryptography.fernet import Fernet
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands, queries
from easybiz.core.notifications.kinds import NotificationKind, register_kind

_KEY = Fernet.generate_key().decode()


def _kind():
    register_kind(
        NotificationKind(
            key="test.pref",
            title_template="x",
            allowed_channels=frozenset({"in_app", "email", "sms"}),
            default_channels=frozenset({"in_app"}),
        )
    )


def test_default_when_no_prefs(synced, db_tenant):
    _kind()
    with tenant_context(db_tenant):
        assert queries.effective_channels(uuid.uuid4(), "test.pref") == {"in_app"}


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_user_default_pref(synced, db_tenant):
    _kind()
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        commands.set_user_preferences(u, [("*", ["email"])])
        assert queries.effective_channels(u, "test.pref") == {"email"}


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_per_kind_overrides_default(synced, db_tenant):
    _kind()
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        commands.set_user_preferences(u, [("*", ["email"]), ("test.pref", ["in_app"])])
        assert queries.effective_channels(u, "test.pref") == {"in_app"}


def test_empty_pref_is_optout_except_mandatory(synced, db_tenant):
    register_kind(
        NotificationKind(
            key="test.mand",
            title_template="x",
            allowed_channels=frozenset({"in_app", "email"}),
            default_channels=frozenset({"in_app"}),
            mandatory_channels=frozenset({"in_app"}),
        )
    )
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(u, [("test.mand", [])])
        assert queries.effective_channels(u, "test.mand") == {"in_app"}


def test_full_optout_when_no_mandatory(synced, db_tenant):
    _kind()
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(u, [("test.pref", [])])
        assert queries.effective_channels(u, "test.pref") == set()


def test_empty_star_falls_through_to_kind_default(synced, db_tenant):
    _kind()  # test.pref default {in_app}
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(u, [("*", [], "daily")])  # cadence-only; empty channels
        assert queries.effective_channels(u, "test.pref") == {"in_app"}


def test_disabled_channel_dropped(synced, db_tenant):
    _kind()
    with tenant_context(db_tenant):
        u = uuid.uuid4()
        commands.set_user_preferences(u, [("test.pref", ["email", "in_app"])])
        assert queries.effective_channels(u, "test.pref") == {"in_app"}

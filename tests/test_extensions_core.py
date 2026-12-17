from django_tenants.utils import tenant_context

from easybiz.core.contracts import DeliveryResult, NotificationChannel
from easybiz.core.kernel import extensions, lifecycle


class _G:
    def __init__(self, tag):
        self.tag = tag


def test_core_contributor_is_returned_and_ordered_first(synced, db_tenant):
    extensions.register("x.point", _G("core"), "core")
    extensions.register("x.point", _G("t"), "timesheets")
    lifecycle.enable_module(db_tenant, "timesheets")
    with tenant_context(db_tenant):
        assert [g.tag for g in extensions.contributors("x.point")] == ["core", "t"]


def test_core_contributor_without_any_module_enabled(synced, db_tenant):
    extensions.register("x.point", _G("core"), "core")
    with tenant_context(db_tenant):
        assert [g.tag for g in extensions.contributors("x.point")] == ["core"]


def test_notification_channel_contract_and_result():
    # NotificationChannel is a typing contract — channels are duck-typed by `.key`/`.deliver`
    # at the extension point, not isinstance-checked.
    assert hasattr(NotificationChannel, "deliver")
    assert DeliveryResult(ok=False, error="e").error == "e"
    assert DeliveryResult(ok=True).error is None

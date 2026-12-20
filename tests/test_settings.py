import importlib
import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.settings import service as settings_service
from easybiz.core.settings.service import SettingsError

NUMERIC_SPEC = {
    "schema": {
        "max_items": {"type": "integer", "title": "Max items", "minimum": 1, "maximum": 10},
    },
    "defaults": {"max_items": 5},
}


def test_secret_key_default_is_long_enough():
    settings = importlib.import_module("config.settings")
    assert len(settings.SECRET_KEY) >= 32


def test_db_name_is_test_db_under_pytest():
    settings = importlib.import_module("config.settings")
    assert settings.DATABASES["default"]["NAME"] == "easybiz_test"


def test_validate_values_accepts_a_good_value():
    spec = settings_service.namespace_spec("core")
    assert settings_service.validate_values(spec, {"locale": "fr"}) == {"locale": "fr"}


def test_validate_values_rejects_unknown_key():
    spec = settings_service.namespace_spec("core")
    with pytest.raises(SettingsError) as exc_info:
        settings_service.validate_values(spec, {"nope": "x"})
    assert "nope" in exc_info.value.errors


def test_validate_values_rejects_wrong_type():
    spec = settings_service.namespace_spec("core")
    with pytest.raises(SettingsError) as exc_info:
        settings_service.validate_values(spec, {"locale": 5})
    assert "locale" in exc_info.value.errors


def test_validate_values_rejects_out_of_range_number():
    with pytest.raises(SettingsError) as exc_info:
        settings_service.validate_values(NUMERIC_SPEC, {"max_items": 11})
    assert "max_items" in exc_info.value.errors


def test_get_settings_returns_defaults_when_nothing_stored(synced, db_tenant):
    with tenant_context(db_tenant):
        result = settings_service.get_settings("core")
        assert result["values"] == {"locale": "en", "timezone": "UTC"}


def test_put_settings_overrides_one_key_and_keeps_other_default(synced, db_tenant):
    with tenant_context(db_tenant):
        actor_id = uuid.uuid4()
        values = settings_service.put_settings("core", {"timezone": "Europe/London"}, actor_id)
        assert values == {"locale": "en", "timezone": "Europe/London"}
        assert settings_service.get_value("core", "timezone") == "Europe/London"
        assert settings_service.get_value("core", "locale") == "en"


def test_core_timezone_is_the_tenant_field_not_a_kv_row(synced, db_tenant):
    from easybiz.core.settings.models import Setting

    with tenant_context(db_tenant):
        settings_service.put_settings("core", {"timezone": "Asia/Karachi"}, uuid.uuid4())
        db_tenant.refresh_from_db()
        assert db_tenant.timezone == "Asia/Karachi"  # single source: the Tenant model field
        assert not Setting.objects.filter(namespace="core", key="timezone").exists()  # not duplicated in the KV
        assert settings_service.get_settings("core")["values"]["timezone"] == "Asia/Karachi"
        assert settings_service.get_value("core", "timezone") == "Asia/Karachi"


def test_get_settings_unknown_namespace_is_not_found(synced, db_tenant):
    with tenant_context(db_tenant):
        with pytest.raises(Exception) as exc_info:
            settings_service.get_settings("nope")
        assert exc_info.value.status == 404

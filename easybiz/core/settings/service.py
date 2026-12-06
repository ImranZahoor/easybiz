from __future__ import annotations

import zoneinfo
from uuid import UUID

from django.db import connection

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.kernel import state
from easybiz.core.kernel.registry import registry
from easybiz.core.settings.models import Setting

_LOCALES = ["en", "en-GB", "fr", "de", "es", "it", "pt", "pt-BR", "nl", "ar", "zh", "ja", "hi", "ur"]
_TIMEZONES = sorted(zoneinfo.available_timezones())

CORE_SETTINGS: dict = {
    "schema": {
        "locale": {"type": "string", "title": "Locale", "enum": _LOCALES},
        "timezone": {"type": "string", "title": "Timezone", "enum": _TIMEZONES},
    },
    "defaults": {"locale": "en", "timezone": "UTC"},
}

_TYPE_CHECKS = {
    "string": lambda v: isinstance(v, str),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
}


class SettingsError(DomainError):
    """One or more setting values failed validation; carries the per-field errors (422)."""

    def __init__(self, errors: dict[str, str]) -> None:
        self.errors = errors
        detail = "; ".join(f"{field}: {message}" for field, message in errors.items())
        super().__init__(f"invalid settings: {detail}", 422)


def list_namespaces() -> list[dict]:
    """The settings namespaces for this tenant: core plus each enabled module that declares settings."""
    namespaces = [{"namespace": "core", "label": "General"}]
    for module_id in sorted(state.enabled_module_ids(connection.tenant)):  # type: ignore[attr-defined]
        manifest = registry.manifest(module_id)
        if manifest is not None and manifest.settings:
            namespaces.append({"namespace": module_id, "label": manifest.name})
    return namespaces


def namespace_spec(namespace: str) -> dict | None:
    """The schema+defaults spec for "core", or an enabled module's non-empty settings block."""
    if namespace == "core":
        return CORE_SETTINGS
    if namespace not in state.enabled_module_ids(connection.tenant):  # type: ignore[attr-defined]
        return None
    manifest = registry.manifest(namespace)
    if manifest is None or not manifest.settings:
        return None
    return manifest.settings


def _field_error(field: dict, value) -> str | None:
    check = _TYPE_CHECKS.get(field["type"])
    if check is None or not check(value):
        return f"must be a {field['type']}"
    if "enum" in field and value not in field["enum"]:
        return f"must be one of {field['enum']}"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        minimum = field.get("minimum")
        maximum = field.get("maximum")
        if minimum is not None and value < minimum:
            return f"must be >= {minimum}"
        if maximum is not None and value > maximum:
            return f"must be <= {maximum}"
    return None


def validate_values(spec: dict, values: dict) -> dict:
    """Validate ``values`` against ``spec["schema"]``; raises SettingsError with every field error."""
    errors: dict[str, str] = {}
    for key, value in values.items():
        field = spec["schema"].get(key)
        if field is None:
            errors[key] = "unknown setting"
            continue
        error = _field_error(field, value)
        if error is not None:
            errors[key] = error
    if errors:
        raise SettingsError(errors)
    return values


def _not_found(namespace: str) -> DomainError:
    return DomainError(f"unknown settings namespace: {namespace}", 404)


def get_settings(namespace: str) -> dict:
    """The namespace's schema plus its values (stored overrides merged over defaults)."""
    spec = namespace_spec(namespace)
    if spec is None:
        raise _not_found(namespace)
    stored = dict(
        Setting.objects.filter(namespace=namespace, scope="tenant", org_unit_id=None).values_list(
            "key", "value"
        )
    )
    return {"schema": spec["schema"], "values": {**spec["defaults"], **stored}}


def put_settings(namespace: str, values: dict, actor_id: UUID | None) -> dict:
    """Validate and upsert ``values`` for a namespace, audit once, and return the merged values."""
    spec = namespace_spec(namespace)
    if spec is None:
        raise _not_found(namespace)
    validated = validate_values(spec, values)
    for key, value in validated.items():
        Setting.objects.update_or_create(
            namespace=namespace,
            key=key,
            scope="tenant",
            org_unit_id=None,
            defaults={"value": value, "updated_by": actor_id},
        )
    audit.record(
        actor_id,
        "settings.updated",
        entity="setting",
        entity_id=namespace,
        after={"keys": list(validated.keys()), "values": validated},
    )
    return get_settings(namespace)["values"]


def get_value(namespace: str, key: str):
    """The stored value for ``key``, else its spec default, else None; never raises."""
    row = Setting.objects.filter(
        namespace=namespace, key=key, scope="tenant", org_unit_id=None
    ).first()
    if row is not None:
        return row.value
    spec = namespace_spec(namespace)
    if spec is not None:
        return spec["defaults"].get(key)
    return None

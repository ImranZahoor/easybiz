from __future__ import annotations

import zoneinfo
from uuid import UUID

from django.db import connection

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.kernel import state
from easybiz.core.kernel.registry import registry
from easybiz.core.org import service as org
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


def _org_chain(org_unit_id) -> list:
    """The unit itself, then its ancestors, nearest first; raises 404 if not a real unit."""
    unit = org.get_unit(org_unit_id)
    return [unit] + org.ancestors(org_unit_id)


def get_settings(namespace: str, org_unit_id: UUID | None = None) -> dict:
    """The namespace's schema plus its effective values for ``org_unit_id`` (or the tenant when
    None): spec defaults, overlaid by the tenant override, overlaid by the org-unit's override
    chain (root first, so the unit's own override wins last). Also returns a per-key ``source``
    (``'default'|'tenant'|'org'``)."""
    spec = namespace_spec(namespace)
    if spec is None:
        raise _not_found(namespace)
    tenant_stored = dict(
        Setting.objects.filter(namespace=namespace, scope="tenant", org_unit_id=None).values_list(
            "key", "value"
        )
    )
    values = {**spec["defaults"], **tenant_stored}
    source = {key: ("tenant" if key in tenant_stored else "default") for key in values}
    if org_unit_id is not None:
        chain_ids = [u.id for u in _org_chain(org_unit_id)]
        by_unit: dict = {}
        for row in Setting.objects.filter(
            namespace=namespace, scope="org", org_unit_id__in=chain_ids
        ):
            by_unit.setdefault(row.org_unit_id, {})[row.key] = row.value
        for uid in reversed(chain_ids):  # root first, the unit itself last, so it wins
            for key, value in by_unit.get(uid, {}).items():
                values[key] = value
                source[key] = "org"
    if namespace == "core":
        # Timezone is a tenant-wide field (numbering, scheduling, dates all key off it), so it
        # lives on the Tenant model, not the settings KV — surface that single source here.
        values["timezone"] = getattr(connection.tenant, "timezone", "UTC") or "UTC"
        source["timezone"] = "tenant"
    return {"schema": spec["schema"], "values": values, "source": source}


def put_settings(
    namespace: str, values: dict, actor_id: UUID | None, org_unit_id: UUID | None = None
) -> dict:
    """Validate and upsert ``values`` at the tenant scope, or at ``org_unit_id`` when given;
    audits once and returns the merged effective values."""
    spec = namespace_spec(namespace)
    if spec is None:
        raise _not_found(namespace)
    if org_unit_id is not None:
        org.get_unit(org_unit_id)  # 404 if not a real tenant unit
    validated = validate_values(spec, values)
    if namespace == "core" and "timezone" in validated:
        # Persist timezone to the tenant-wide model field, not the KV (see get_settings).
        tenant = connection.tenant
        tenant.timezone = validated.pop("timezone")
        tenant.save(update_fields=["timezone"])
    scope = "org" if org_unit_id is not None else "tenant"
    for key, value in validated.items():
        Setting.objects.update_or_create(
            namespace=namespace,
            key=key,
            scope=scope,
            org_unit_id=org_unit_id,
            defaults={"value": value, "updated_by": actor_id},
        )
    audit.record(
        actor_id,
        "settings.updated",
        entity="setting",
        entity_id=namespace,
        after={
            "keys": list(validated.keys()),
            "values": validated,
            "org_unit_id": str(org_unit_id) if org_unit_id else None,
        },
    )
    return get_settings(namespace, org_unit_id)["values"]


def get_value(namespace: str, key: str, org_unit_id: UUID | None = None):
    """The effective value for ``key``: nearest org-unit override in the chain, else the tenant
    override, else the spec default, else None; never raises (beyond a bad ``org_unit_id``)."""
    if namespace == "core" and key == "timezone":
        return getattr(connection.tenant, "timezone", "UTC") or "UTC"
    if org_unit_id is not None:
        chain_ids = [u.id for u in _org_chain(org_unit_id)]
        by_unit = dict(
            Setting.objects.filter(
                namespace=namespace, key=key, scope="org", org_unit_id__in=chain_ids
            ).values_list("org_unit_id", "value")
        )
        for uid in chain_ids:
            if uid in by_unit:
                return by_unit[uid]
    row = Setting.objects.filter(
        namespace=namespace, key=key, scope="tenant", org_unit_id=None
    ).first()
    if row is not None:
        return row.value
    spec = namespace_spec(namespace)
    if spec is not None:
        return spec["defaults"].get(key)
    return None

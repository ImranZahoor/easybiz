# F5 — Settings (v1) — design

**Status:** design (for build). Date: 2026-12-04. Grounds on `ERP-CORE-SPEC.md` §F5.

## Intent
Typed, per-tenant configuration for core + modules, editable from a tenant-admin **Settings** screen — and made *real* by wiring the timesheets module to read its settings (so changing a setting changes behavior, not just a stored value).

## v1 scope (what we build now)
A **tenant-scoped, schema-validated settings store** + the Settings UI + timesheets as the first consumer.

**Backend:**
- **Model** `settings_setting` (tenant schema): `id`, `namespace`, `key`, `value` (JSON), `updated_by` (uuid, null), `updated_at`. Unique `(namespace, key)`. *(The full spec's `scope`/`org_unit_id` columns are included as `scope` default `"tenant"` + nullable `org_unit_id` for forward-compat, but v1 only ever reads/writes tenant scope.)*
- **Setting schemas** come from two sources, merged into a registry:
  - **core namespace** — a built-in schema declared in the settings service (like `CORE_MENU`): `locale` (string, default `"en"`), `timezone` (string, default `"UTC"`).
  - **module namespaces** — each enabled module's manifest gains an optional `"settings": {"schema": {...}, "defaults": {...}}`. **Timesheets declares**: `max_hours_per_entry` (number, default `24`, min `0.25`, max `24`), `require_reject_reason` (boolean, default `false`).
- **Validation** — a **minimal typed validator** (no new dependency; `jsonschema` is not installed). Supports a constrained schema subset per key: `type` ∈ `string|integer|number|boolean`, optional `enum`, `minimum`/`maximum` (numbers), and the per-namespace `defaults`. Invalid value/type → `PolicyError`-style `SettingsError` → **422 with field errors**. Unknown namespace → **404**. A disabled module's namespace is **hidden** (its stored values are kept).
- **Service** (`easybiz/core/settings/`): `get_settings(tenant, namespace) -> {schema, values}` (merged defaults + stored); `put_settings(tenant, namespace, values, actor) -> values` (validate → upsert the changed keys → audit `settings.updated`); `get_value(namespace, key)` (the read helper modules use, with the default fallback).
- **Endpoints** (`easybiz/core/api/core_routes.py`): `GET /api/core/settings/{namespace}` → `{schema, values}` (guard `core.settings.read`); `PUT /api/core/settings/{namespace}` body `{values: dict}` → `{values}` (guard `core.settings.manage`).
- **Permissions** (`core_permissions.py`): add `core.settings.read` ("View settings"), `core.settings.manage` ("Change settings"). CORE_MENU "Settings" entry gated on `core.settings.read`.
- **Timesheets consumer** (makes it real): `create_entry` validates `hours <= settings.get_value("timesheets","max_hours_per_entry")` (replacing the hardcoded `<= 24` upper bound — keep the `> 0` / 2-dp checks); `reject_entry` requires a non-empty `review_note` when `settings.get_value("timesheets","require_reject_reason")` is true (→ 422).
- Migration; tests on real Postgres; **security review** (new permissions + settings that drive enforcement).

**Frontend:**
- A **schema-driven Settings screen** (`/settings`): one section/tab per namespace (General/Regional = `core`; Timesheets = `timesheets`), each rendered from its JSON Schema — string→Input, number→number Input (min/max), boolean→Checkbox, enum→Select. Load `{schema, values}`, edit, **Save** per namespace (PUT; 422 → inline field errors). Gated on `core.settings.manage` for editing (read-only with `core.settings.read` only).
- Regenerate the tenant client.

## Deferred (explicitly out of v1 — recorded, not built)
- **Org-unit-scoped settings** — needs F3 (org model), not built. The `scope`/`org_unit_id` columns exist for forward-compat; resolution is tenant-only now.
- **Secrets (`x-secret` + Fernet encryption + masking)** — no v1 setting is a secret; reserve the `x-secret` marker, build encryption when a secret setting appears.
- **Feature flags** (`flags_feature` public + `settings_flagoverride` + `flags.is_on` + platform flag management) — a distinct mechanism; the Settings screen doesn't need it. Build as its own slice.

## Decisions baked in (my calls)
- v1 = **tenant-scope typed settings only**; org/secrets/flags deferred (above).
- **Minimal validator**, not a JSON-Schema library (no new dep; the schema subset covers the v1 settings).
- **core settings** (locale/timezone) declared in the service (core has no manifest), mirroring how `CORE_MENU` is a core-side registry.
- Company **name** is NOT a setting — it's `Tenant.name`, managed by the platform console's rename; the Settings screen's "General" is locale/timezone. *(If desired later, show the tenant name read-only here.)*
- **Timesheets is the first real consumer** so settings are demonstrably live (max-hours + reject-reason enforced), satisfying the spirit of F5's acceptance.

## What's left to the builder
The plan specifies exact model fields, the validator's accepted schema subset, the two namespaces' schemas/defaults, endpoint signatures, the timesheets wiring, and tests. Paired PRs: **BE** (store + registry + validator + endpoints + permissions + timesheets consumer + migration; security-reviewed) then **FE** (schema-driven screen + client regen).

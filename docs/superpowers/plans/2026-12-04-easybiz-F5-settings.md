# F5 — Settings (v1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A tenant-scoped, schema-validated **settings** store (core + per-module namespaces) with `GET/PUT /api/core/settings/{namespace}`, new `core.settings.*` permissions, a schema-driven **Settings** screen, and timesheets wired as the first real consumer (max-hours + reject-reason enforced by settings).

**Architecture:** Paired BE→FE, stacked PRs. New per-tenant `easybiz.core.settings` app (model + service + a minimal typed validator). Setting schemas come from a core-side registry (`core` namespace) + each enabled module's manifest `"settings"`. No new dependency (hand-rolled validator; `jsonschema` is not installed).

**Spec:** `docs/superpowers/specs/2026-12-04-easybiz-F5-settings-v1-design.md` (grounds on `ERP-CORE-SPEC.md` §F5). **Deferred (do NOT build):** org-unit scope (F3 unbuilt), secrets/Fernet, feature flags.

## Global Constraints
- `settings` is a **TENANT app** (per-tenant schema) — register `"easybiz.core.settings"` in `config/settings.py` `TENANT_APPS` (mirror how `easybiz.core.iam`/`audit` are set up: `__init__.py`, `apps.py` AppConfig, `models.py`, `migrations/`).
- **Model `Setting`** (`easybiz/core/settings/models.py`): `id` UUIDField pk; `namespace` CharField(100); `key` CharField(100); `value` JSONField; `scope` CharField(20, default `"tenant"`); `org_unit_id` UUIDField(null=True); `updated_by` UUIDField(null=True); `updated_at` DateTimeField(auto_now=True). `unique_together = ("namespace","key","scope","org_unit_id")`. (v1 only ever uses scope=`"tenant"`, org_unit_id=null.)
- **Namespace spec shape** = `{"schema": {<key>: {"type": "string"|"integer"|"number"|"boolean", "enum"?: [...], "minimum"?, "maximum"?, "title"?}}, "defaults": {<key>: <value>}}`.
- **core namespace** (declared in the service, like `CORE_MENU`): schema `locale` (string, default `"en"`), `timezone` (string, default `"UTC"`).
- **Minimal validator** — accept only keys in the namespace schema; each value must match `type` (python: str/int/number(int|float)/bool, with bool NOT accepted for number), satisfy `enum`/`minimum`/`maximum` when present. Collect per-field errors; raise `SettingsError(errors: dict, status=422)` on any. Unknown namespace → a 404-mapped error.
- `SettingsError` subclasses `easybiz.core.errors.DomainError` (so the existing exception handler maps it); include the field-errors dict in the detail.
- House style: no module docstrings, terse docstrings, imports at top (no inline imports). Backend tests on **real Postgres**. **Security-review before the backend PR** (new permissions + settings that drive enforcement). `gh auth switch --user ImranZahoor`. No co-author/emoji lines.
- Gate: backend `uv run pytest`; frontend typecheck ×3 + tests + `bun run --filter @easybiz/shell build`.

## Review Focus
- **Validation 422 with field errors** — a wrong-typed/out-of-range/unknown-key value is rejected per-field, nothing is written → Task 1/2 test.
- **Defaults vs stored merge** — `GET` returns defaults merged with stored values; `get_value` returns the stored value or the default → Task 1 test.
- **Disabled-module namespace hidden, values kept** — a disabled module's namespace 404s on GET/PUT but its stored rows are not deleted → Task 2 test.
- **Timesheets enforcement is live** — lowering `max_hours_per_entry` rejects an over-limit entry create (422); turning on `require_reject_reason` makes a note-less reject 422; defaults preserve current behavior → Task 3 test.
- **Permission guards** — read needs `core.settings.read`, write needs `core.settings.manage`; a reader can't PUT (403) → Task 2 test.

---

## PART A — Backend (PR 1, branch `f5-settings-backend`)

### Task 1: `settings` app — model, validator, service, core namespace
**Files:**
- Create: `easybiz/core/settings/__init__.py`, `apps.py` (AppConfig name `easybiz.core.settings`), `models.py` (`Setting`), `migrations/__init__.py`.
- Create: `easybiz/core/settings/service.py` — `CORE_SETTINGS` (the core namespace spec); `validate_values(spec, values) -> dict` (raises `SettingsError` with field errors); `get_settings(namespace) -> {"schema":…, "values":…}` (merged defaults + stored; raises not-found for an unknown/None spec); `put_settings(namespace, values, actor_id) -> dict` (validate → upsert changed keys → `audit.record("settings.updated", …)` → return merged values); `get_value(namespace, key)` (stored or default); `namespace_spec(namespace) -> dict | None` (core → CORE_SETTINGS; else `None` here — module specs added in Task 2). `SettingsError(DomainError)`.
- Modify: `config/settings.py` — add `"easybiz.core.settings"` to `TENANT_APPS`.
- Migration: `makemigrations settings`.
- Test: `tests/test_settings.py`.

- [ ] **Step 1: failing tests** — `validate_values` passes a good `{locale:"fr"}`; rejects an unknown key, a wrong type (`locale: 5`), and (for a numeric schema) an out-of-range value — each as `SettingsError` carrying the offending field. `get_settings("core")` returns `{schema, values}` with defaults (`locale:"en", timezone:"UTC"`) when nothing stored; after `put_settings("core", {timezone:"Europe/London"}, actor)`, `get_settings` shows the override + the untouched default, and `get_value("core","timezone")` is `"Europe/London"` while `get_value("core","locale")` is the default. An unknown namespace raises not-found.
- [ ] **Step 2–4: FAIL → implement → PASS** (+ full suite; new migration applies).
- [ ] **Step 5: Commit** "Add settings app: Setting model, typed validator, core namespace service".

### Task 2: Manifest settings + registry + endpoints + permissions + menu
**Files:**
- Modify: `easybiz/core/kernel/manifest.py` — `Manifest` gains `settings: dict = field(default_factory=dict)`; `parse_manifest` reads `data.get("settings", {})` (validate it's a dict with optional `schema`/`defaults` dicts) + include in `to_dict`.
- Modify: `easybiz/core/settings/service.py` — `namespace_spec(namespace)` now also resolves a module namespace: if `namespace` is an ENABLED module id with a manifest `settings`, return it; a disabled module or a module without settings → `None` (namespace hidden). (Use `registry.manifest(id)` + `state.is_enabled`/`enabled_module_ids`.)
- Modify: `easybiz/core/kernel/core_permissions.py` — add `("core.settings.read","View settings")`, `("core.settings.manage","Change settings")`.
- Modify: `easybiz/core/iam/service.py` — append `{"label":"Settings","route":"/settings","permission":"core.settings.read"}` to `CORE_MENU`.
- Modify: `easybiz/core/api/core_routes.py` + `types.py` — `SettingsOut {namespace:str, schema:dict, values:dict}`, `SettingsIn {values:dict}`; `GET /settings/{namespace}` (guard `core.settings.read`) → `SettingsOut`; `PUT /settings/{namespace}` (guard `core.settings.manage`, body `SettingsIn`) → `SettingsOut`. Unknown/disabled namespace → 404.
- Test: `tests/test_settings.py` / `tests/test_core_api.py`.

- [ ] **Step 1: failing tests** — `GET /api/core/settings/core` (as a `core.settings.read` user) → 200 `{namespace:"core", schema, values}`; a `core.settings.read`-only user PUTting → 403; `PUT /settings/core {values:{timezone:"Europe/London"}}` (manage) → 200 with the override; a bad value → 422 with the field error; an unknown namespace → 404; a user with `core.settings.read` gets the Settings menu item from `/auth/me`, without it does not. A module manifest declaring `settings` exposes that namespace when enabled; a disabled module's namespace → 404 (and its stored rows persist).
- [ ] **Step 2–4: FAIL → implement → PASS.**
- [ ] **Step 5: Commit** "Settings API: manifest schemas, endpoints, permissions, menu entry".

### Task 3: Timesheets consumer (settings drive enforcement)
**Files:**
- Modify: `easybiz/modules/timesheets/manifest.json` — add `"settings": {"schema": {"max_hours_per_entry": {"type":"number","minimum":0.25,"maximum":24,"title":"Max hours per entry"}, "require_reject_reason": {"type":"boolean","title":"Require a reason when rejecting"}}, "defaults": {"max_hours_per_entry": 24, "require_reject_reason": false}}`.
- Modify: `easybiz/modules/timesheets/commands.py` — `create_entry`: the upper bound uses `settings.get_value("timesheets","max_hours_per_entry")` instead of the hardcoded `24` (keep `> 0` and the 2-dp check); the error message reflects the configured max. `_review` (reject path): when `new_status == REJECTED` and `settings.get_value("timesheets","require_reject_reason")` is true and `params.review_note` is blank → `TimesheetError(…, 422)`.
- Test: `tests/test_timesheets_settings.py` (or extend the timesheets tests).

- [ ] **Step 1: failing tests** — with defaults, current behavior holds (hours ≤ 24 ok, 24.01 rejected; a note-less reject succeeds). After `put_settings("timesheets", {max_hours_per_entry: 8})`, creating a 9-hour entry → 422; an 8-hour entry → ok. After `put_settings("timesheets", {require_reject_reason: true})`, `reject_entry` with a blank `review_note` → 422; with a note → ok.
- [ ] **Step 2–4: FAIL → implement → PASS** (+ existing timesheets tests green).
- [ ] **Step 5: Commit** "Timesheets: read max-hours + require-reject-reason from settings".

### Task 4: Regenerate the tenant client
- [ ] `refresh-schema` + `generate`; confirm `SettingsOut`/`SettingsIn` + the `ListSettings`/`UpdateSettings` hooks appear; typecheck the package. Commit "Regenerate tenant client for settings".

> PART A ships as PR 1 after a **security review** (new permissions + settings-driven enforcement). PART B stacks on it.

---

## PART B — Frontend (PR 2, stacked, branch `f5-settings-frontend`)

### Task 5: Schema-driven Settings screen
**Files:**
- Create: `frontend/apps/shell/src/routes/settings/settingsAdmin.ts` — hooks `useSettings(namespace)` (GET), `useUpdateSettings()` (PUT), invalidation; a `fieldInput(schemaEntry)` descriptor helper (type → control kind) + `NAMESPACES` list (`[{id:'core', label:'General'}, {id:'timesheets', label:'Timesheets'}]`; core always, timesheets only when the user can read it — or just attempt and hide a 404 namespace).
- Create: `frontend/apps/shell/src/routes/settings/Settings.tsx` — PageHeader "Settings"; a section per namespace, each rendered from its `schema`: `string`→Input, `number`/`integer`→number Input (min/max), `boolean`→Checkbox, `enum`→Select (`title` as the label, else the key). Load `{schema, values}` per namespace; local edits; **Save** per section → `UpdateSettings({namespace, data:{values}})`; a 422 maps field errors to the inputs (via `Field error`); editing gated on `hasPermission('core.settings.manage')` (read-only otherwise). `handleMutationError`/Toast + route registration like the other COMPANY screens.
- Modify: `frontend/apps/shell/src/app/routes.tsx` — `/settings` → `<Settings/>`.
- Test: `Settings.test.tsx` + `settingsAdmin.test.ts`.

- [ ] **Step 1: failing tests** — renders the General section (locale/timezone inputs) + the Timesheets section (a number input for max hours, a checkbox for require-reject-reason) from the schemas; editing + Save calls `UpdateSettings` with the changed `values` for that namespace + invalidates; a 422 response shows the field error inline; a user without `core.settings.manage` sees read-only controls + no Save; `fieldInput` maps each schema type to the right control.
- [ ] **Step 2–4: FAIL → implement → PASS** (+ full frontend suite).
- [ ] **Step 5: Commit** "Add schema-driven tenant Settings screen".

---

## Notes for the executor
- Build the schema registry so **core** is always present and **module** namespaces come from enabled manifests; a disabled module's namespace is hidden (404) but its stored rows are kept.
- Timesheets is the proof settings are live — keep its default behavior identical (max 24, reason optional) so existing tests pass, and make the new tests drive behavior via `put_settings`.
- The FE form is **schema-driven** (render from `schema`, don't hardcode fields) so new settings appear automatically.
- Deferred, do NOT build: org-unit scope, secrets/Fernet, feature flags (recorded in the design).

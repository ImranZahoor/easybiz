# Notifications Slice 3 — Per-User Preferences

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Let each user choose which channel(s) they receive on — a user-level default plus per-kind overrides, with opt-out honored (no channels → not sent) except `mandatory_channels`, all bounded by the tenant's enabled channels. `notify()` resolves channels per recipient, and the Account→Notifications settings become real (replacing today's cosmetic localStorage version).

**Architecture:** `notif_preference` (per-tenant, per-user) stores channel selections; `kind="*"` is the user's default, specific kinds are overrides. `effective_channels(user, kind, available)` = `(per-kind pref ?? user-default pref ?? kind.default_channels) ∪ mandatory ∩ allowed ∩ available`. `notify()` calls it per recipient. A kinds-catalog endpoint tells the UI what kinds + channels exist; a caller-scoped preferences endpoint reads/writes the user's rows.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Routing & preferences). Builds on Slices 1–2 (merged). **Deferred to a follow-up (Slice 3b):** per-tenant `notif_template` override rows + template-editing UI, and the channel-config admin UI (the Slice-2 API covers config; this slice is user preferences).

## Global Constraints

- Backend tests on **real PostgreSQL**. House style: `queries.py`/`commands.py`/thin `api.py`; `DomainError`; `StrEnum`; terse one-line docstrings; **minimal/no inline comments** (recurring correction — keep it clean); imports at top.
- Preferences are **caller-scoped**: a user reads/writes only their own rows (auth = `authenticated`, keyed on `request.auth.id`), never another user's.
- Opt-out semantics: an explicit empty channel set for a kind means "off" except `mandatory_channels`; a *missing* row falls through to the user default then the kind default.
- Frontend: `@easybiz/ui` from source; regen the orval client after the backend endpoints exist.

## Review Focus

- **Caller isolation:** GET/PUT preferences only ever touch `request.auth.id`'s rows; no cross-user read/write (Task 4 tests a second user).
- **Resolution precedence & opt-out:** per-kind override beats user-default beats kind-default; empty set = opt-out but `mandatory_channels` still deliver; tenant-disabled channel drops out even if chosen (Task 2 unit tests each branch).
- **notify() per-recipient:** two users with different prefs for the same kind get different channels from one `notify()` call (Task 3).
- **Mandatory non-suppressible:** a user cannot remove a mandatory channel via prefs (Task 2/3).

---

## Task 1: `NotificationKind.label` + `notif_preference` model

**Files:** `kinds.py`, `models.py` (+migration); Test `tests/test_notif_preference_model.py`

**Interfaces — Produces:**
- `NotificationKind` gains `label: str = ""` (UI display; empty → fall back to `key`). Set `core.role_changed` label `"Access changes"`.
- `Preference` model (`db_table="notif_preference"`): `user_id` (UUID, index), `kind` (CharField — a kind key or `"*"`), `channels` (JSONField, list[str]), `updated_at`. `unique_together=(user_id, kind)`.

- [ ] Step 1: Failing test — create a `Preference(user_id, kind="*", channels=["in_app"])`, reload, `channels == ["in_app"]`; the `(user_id, kind)` unique constraint rejects a duplicate.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_notif_preference_model.py -v`
- [ ] Step 3: Add `label` to `NotificationKind`; add `Preference` model; `makemigrations notifications`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: notification preference model + kind label`.

## Task 2: Preference commands/queries + `effective_channels`

**Files:** `commands.py`, `queries.py`; Test `tests/test_notif_preferences.py`

**Interfaces:**
- Consumes: Task 1 `Preference`; Slice-2 `enabled_channel_keys`; kind registry.
- Produces: `commands.set_user_preferences(user_id, rows: list[tuple[str, list[str]]])` (replaces that user's rows atomically). `queries.get_user_preferences(user_id) -> dict[str, list[str]]`. `queries.effective_channels(user_id, kind_key) -> set[str]`: resolve `base = per-kind pref ?? user "*" pref ?? kind.default_channels`; `return (set(base) | kind.mandatory_channels) & kind.allowed_channels & (enabled_channel_keys() | {"in_app"})`.

- [ ] Step 1: Failing tests (unit, `tenant_context`): default (no prefs) → kind defaults; a user-default `"*"=["email"]` with email enabled → email (+in_app if allowed? only if in default/base — here base=["email"], so email only); a per-kind override beats the `"*"` default; empty override `[]` → only `mandatory_channels`; a mandatory channel survives an empty/omitting pref; a tenant-disabled channel is dropped even if chosen.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: preference resolution (effective_channels)`.

## Task 3: `notify()` resolves channels per recipient

**Files:** `service.py`; Test extend `tests/test_notify_deliveries.py`

**Interfaces:**
- Consumes: Task 2 `effective_channels`.
- Produces: `notify()` computes effective channels **per recipient** via `effective_channels(user_id, kind)` (replacing the single shared calc). Rendering stays shared; row/delivery creation uses each user's set.

- [ ] Step 1: Failing test — a kind allowing {in_app, email} with email enabled; user A default `"*"=["in_app"]`, user B `"*"=["in_app","email"]`; one `notify([A,B], kind)` → A has only an in-app notification (no email delivery), B has in-app + an email delivery.
- [ ] Step 2: Run → FAIL (notify currently ignores prefs).
- [ ] Step 3: Implement per-recipient resolution.
- [ ] Step 4: Run → PASS (plus existing `test_notify_deliveries`/`test_notify_inapp` green — defaults unchanged when no prefs).
- [ ] Step 5: Commit `feat: per-recipient channel resolution in notify()`.

## Task 4: Kinds-catalog + preferences API

**Files:** `schemas.py`, `api.py`, `queries.py`; Test `tests/test_notif_preferences_api.py`

**Interfaces:**
- Produces (auth = `authenticated`, caller-scoped):
  - `GET /api/core/notifications/kinds` → `{kinds: [{key, label, allowed_channels, default_channels, mandatory_channels}], available_channels: [...]}` where `available_channels = sorted(enabled_channel_keys() | {"in_app"})`. (Safe for any user — channel *names* only, no config/secrets.)
  - `GET /api/core/notifications/preferences` → `{items: [{kind, channels}]}` for `request.auth.id`.
  - `PUT /api/core/notifications/preferences` (body `{items: [{kind, channels}]}`) → replaces the caller's rows; returns the stored items.

- [ ] Step 1: Failing tests — PUT then GET round-trips the caller's prefs; a second user's GET is unaffected (isolation); `GET /kinds` lists `core.role_changed` with its label + channel sets and `available_channels` includes `in_app`; PUT only writes the caller's rows (user A PUT doesn't change user B).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement schemas, queries (`kinds_catalog`), API routes (mount on the notifications router).
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: notification kinds-catalog + preferences API`.

## Task 5: Real Account→Notifications settings UI

**Files:** regen `frontend/packages/api-client`; rewrite `frontend/apps/shell/src/routes/account/AccountNotifications.tsx`; adjust `frontend/apps/shell/src/routes/account/preferences.ts` (drop the cosmetic notification-events bits; keep panel/shortcut UI prefs); Test `AccountNotifications.test.tsx`

**Interfaces:**
- Consumes: generated hooks for `/kinds`, `/preferences` (GET/PUT).
- Produces: the "Notify me when" card becomes a real matrix driven by `/kinds` (rows = kinds incl. a leading "All notifications" default row for `"*"`; columns = `available_channels`), initialized from `/preferences`, mandatory cells checked+disabled, channels limited to each kind's `allowed_channels ∩ available_channels`. Changes PUT the full set. Drop the "Sample — not delivered" alert. Keep the "Panel and keyboard" card (those are client UI prefs, not the notification backend).

- [ ] Step 1: Regen client (`refresh-schema` + `generate`) — backend routes from Task 4 must exist.
- [ ] Step 2: Failing test — mock the generated hooks; render shows a row per kind + the default row with checkboxes per available channel, mandatory locked; toggling a channel calls the PUT mutation with the updated set. (RED: current UI reads localStorage.)
- [ ] Step 3: Run → FAIL. `bun run --filter '@easybiz/shell' test -- --run AccountNotifications`
- [ ] Step 4: Implement the rewrite; update `preferences.ts`; keep typecheck clean.
- [ ] Step 5: Run → PASS + `typecheck`.
- [ ] Step 6: Commit `feat: real Account notification preferences UI`.

---

## Self-review

- **Spec coverage (Routing & preferences):** per-user default + per-kind overrides ✓ (T1/T2/T4), opt-out honored + mandatory non-suppressible ✓ (T2/T3), tenant on/off bounds choices ✓ (T2), per-recipient notify ✓ (T3), real settings UI ✓ (T5). Deferred (noted): `notif_template` overrides + template UI, channel-config admin UI (Slice 3b).
- **Type consistency:** `effective_channels(user_id, kind_key)` (T2) consumed by `notify()` (T3); `Preference.channels` list ↔ API `channels` ↔ UI matrix; `available_channels` from `/kinds` drives the UI columns.
- **Review Focus → tests:** caller isolation (T4), resolution precedence + opt-out + mandatory + tenant-gate (T2), per-recipient (T3). Pinned.
- **No secrets/auth-sensitive surface** here (prefs are the caller's own channel choices; `/kinds` exposes only channel names) — no dedicated security review needed beyond the isolation tests.

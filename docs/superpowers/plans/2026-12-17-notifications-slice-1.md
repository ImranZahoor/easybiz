# Notifications Slice 1 — Foundation + In-App (End-to-End) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `easybiz.core.notifications` core service with a pluggable channel architecture and a fully working **in-app** channel, end-to-end: a domain event → `notify()` → `notif_notification` rows → REST → the real top-bar bell (replacing today's faked bell).

**Architecture:** Core app in `TENANT_APPS` (per-tenant tables). `notify(user_ids, kind, context)` resolves a code-registered *kind*, computes effective channels, and writes a `notif_notification` row per recipient for the in-app channel. Channels are providers registered at the `core.notification_channels` extension point (`NotificationChannel` Protocol). A core `@subscribe` handler proves event→notification. REST serves the caller's notifications (keyset-paginated) with read/read-all. The frontend bell swaps from faked aggregates to the real endpoint, refreshed by polling.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, pytest on real PostgreSQL; frontend Bun+Vite+React18+TS+orval+TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Slice 1 bullet). This slice deliberately excludes: `notif_delivery`, email, per-tenant channel config/secrets, the delivery/digest worker, scheduling, preferences, and templates-as-DB-rows (all later slices).

## Global Constraints

- Backend tests run on **real PostgreSQL**, never sqlite/mocks (`conftest` fixtures `synced`/`provision`). Per-tenant tables are created via `migrate_schemas`.
- House style: no module docstrings; terse one-line docstrings; minimal inline comments; imports at top. Reads in `queries.py`, writes/domain-rules in `commands.py`, thin `api.py` handlers (guard→parse→call→shape). Domain errors subclass `easybiz.core.errors.DomainError(message, status)`. Enums are `enum.StrEnum` with `.choices()`.
- Core app ⇒ `module_id_for("easybiz.core.notifications.*")` returns `"core"`, so `@subscribe` needs **no manifest**; but the kernel does **not** auto-import core app code — the app's `AppConfig.ready()` must import its `handlers` and `providers`.
- The notifications app label is `notifications`; tables are `notif_*` (via `Meta.db_table`).
- Frontend: `@easybiz/ui` resolves from source; orval regenerates hooks from the live OpenAPI (`bun run <regen>` — the api-client package's generate script). Access token is in-memory; use the generated hooks (they carry auth via the mutator).
- Do NOT `git add` untracked docs/.DS_Store/`.env`/`install.sh`/`frontend/pnpm-workspace.yaml`/`frontend/design-notes`.

## Review Focus

- **Cross-tenant isolation:** `GET /notifications` must only ever return the **caller's** rows in the **caller's** tenant schema; a user must not read another user's or another tenant's notifications (Task 6 tests a second user + is schema-scoped by django-tenants). 
- **`read`/`read-all` authorization:** marking read must be restricted to the caller's own notifications; reading-all must not touch other users' rows (Task 6).
- **Extension-point core regression:** the `contributors()` change must not break existing module contributors (hr/timesheets) or ordering — a module contributor and a core contributor must coexist, core ordered deterministically (Task 1 tests both).
- **Idempotent handler:** the `core.role.changed` handler runs under at-least-once delivery; re-dispatching the same event must not double-create notifications (Task 5 tests a second dispatch of the same event id via the inbox ledger / idempotent create).
- **Unknown/empty recipients & kinds:** `notify()` with an unknown kind raises a clear `DomainError`; empty `user_ids` is a no-op; a kind whose effective channels exclude in-app creates no row (Task 4).

---

## Task 1: Extension point supports `"core"` contributors + `NotificationChannel` contract

**Files:**
- Modify: `easybiz/core/kernel/extensions.py` (`contributors`)
- Modify: `easybiz/core/contracts.py` (add `NotificationChannel`, `DeliveryResult`)
- Test: `tests/test_extensions_core.py`, `tests/test_contracts.py` (or extend existing contract test if present)

**Interfaces:**
- Produces: `extensions.contributors(point)` now includes impls registered with `module_id="core"` (always enabled, ordered **first**, before module contributors which keep dependency/load order). `NotificationChannel` Protocol in `contracts`:
  ```python
  @runtime_checkable
  class NotificationChannel(Protocol):
      __contract_version__: str = "1.0.0"
      key: str  # "in_app", "email", …
      def deliver(self, *, target: str, subject: str, body: str, data: dict) -> "DeliveryResult": ...
  ```
  `DeliveryResult` = frozen dataclass `{ok: bool, error: str | None = None}`.

- [ ] **Step 1: Write the failing test** — `tests/test_extensions_core.py`:
  - `test_core_contributor_is_returned_and_ordered_first`: under an active tenant (`tenant_context`), `extensions.register("x.point", core_impl, "core")` and `extensions.register("x.point", hr_impl, "hr")` (hr enabled) → `contributors("x.point")` returns `[core_impl, hr_impl]` (core first). 
  - `test_core_contributor_without_any_module_enabled`: register only a core impl → returned (today raises `ValueError` from `load_order().index("core")`).

- [ ] **Step 2: Run it, verify it fails** — `uv run pytest tests/test_extensions_core.py -v` → FAIL (ValueError or core impl dropped).

- [ ] **Step 3: Implement** — in `contributors()`: treat `module_id == "core"` as always enabled (skip `state.is_enabled`), and in the sort place core entries first (e.g. order key = `-1` for core, else `order.index(mid)`), preserving module load order among non-core. Add `NotificationChannel` + `DeliveryResult` to `contracts.py`.

- [ ] **Step 4: Run tests** — `uv run pytest tests/test_extensions_core.py -v` → PASS. Also run the existing extension-point/demo tests (`uv run pytest -k "extension or greeter or demo" -v`) → PASS (no regression).

- [ ] **Step 5: Commit** — `feat: extension point supports core contributors + NotificationChannel contract`.

## Task 2: Notifications app + `notif_notification` model

**Files:**
- Create: `easybiz/core/notifications/__init__.py`, `apps.py`, `models.py`, `enums.py`, migrations/
- Modify: `config/settings.py` (add `"easybiz.core.notifications"` to `TENANT_APPS`)
- Test: `tests/test_notifications_model.py`

**Interfaces:**
- Produces: `Notification` model (`db_table="notif_notification"`): `id` UUID pk, `user_id` UUID (indexed), `kind` CharField, `title` CharField, `body` TextField(blank), `link` CharField(blank), `data` JSONField(default dict), `created_at` auto, `read_at` DateTimeField(null). Index on `(user_id, read_at)` and `(user_id, -created_at)`. `NotificationStatus`/read handled via `read_at` null-ness (no status enum needed yet). `NotificationsConfig(AppConfig)` with `label="notifications"`, `name="easybiz.core.notifications"`, and `ready()` importing `.handlers` and `.providers` (guarded).

- [ ] **Step 1: Write the failing test** — `tests/test_notifications_model.py::test_notification_row_roundtrip`: in `tenant_context`, create a `Notification(user_id=…, kind="core.role_changed", title="x")`, reload, assert `read_at is None` and `data == {}`.

- [ ] **Step 2: Run, verify fail** — `uv run pytest tests/test_notifications_model.py -v` → FAIL (app/table missing).

- [ ] **Step 3: Implement** — scaffold the app (mirror `easybiz/core/files/apps.py`); add to `TENANT_APPS`; write `models.py` + `enums.py`; empty `handlers.py`/`providers.py`; `ready()` imports them; `uv run manage.py makemigrations notifications`.

- [ ] **Step 4: Run** — `uv run pytest tests/test_notifications_model.py -v` → PASS (fixture runs `migrate_schemas`).

- [ ] **Step 5: Commit** — `feat: notifications app + notif_notification model`.

## Task 3: Notification *kind* registry

**Files:**
- Create: `easybiz/core/notifications/kinds.py`
- Test: `tests/test_notification_kinds.py`

**Interfaces:**
- Produces:
  ```python
  @dataclass(frozen=True)
  class NotificationKind:
      key: str
      title_template: str            # Django template string over context
      body_template: str = ""
      allowed_channels: frozenset[str] = frozenset({"in_app"})
      default_channels: frozenset[str] = frozenset({"in_app"})
      mandatory_channels: frozenset[str] = frozenset()
      digestable: bool = False
  def register_kind(kind: NotificationKind) -> None     # dup key raises KindError
  def get_kind(key: str) -> NotificationKind            # unknown raises KindError(404? no—400)
  def all_kinds() -> list[NotificationKind]
  ```
  `KindError(DomainError)` status 400. Register one core kind now: `core.role_changed` (title `"Your access was updated"`, in-app default, not mandatory).

- [ ] **Step 1: Failing test** — `tests/test_notification_kinds.py`: register/get roundtrip; duplicate key raises `KindError`; `get_kind("nope")` raises `KindError`; `core.role_changed` is present (registered at import).

- [ ] **Step 2: Run, fail** — `uv run pytest tests/test_notification_kinds.py -v`.

- [ ] **Step 3: Implement** `kinds.py` with the registry + the `core.role_changed` registration at module import (imported via `apps.ready()` → import `kinds` from `providers` or directly in `ready()`).

- [ ] **Step 4: Run, pass.**

- [ ] **Step 5: Commit** — `feat: notification kind registry`.

## Task 4: `InAppChannel` provider + `notify()` + queries

**Files:**
- Create: `easybiz/core/notifications/channels.py` (`InAppChannel`), `providers.py` (register), `service.py` (`notify`, render), `queries.py` (`list_for_user`)
- Test: `tests/test_notify_inapp.py`

**Interfaces:**
- Consumes: Task 1 `NotificationChannel`/`contributors`; Task 3 `get_kind`; Task 2 `Notification`.
- Produces:
  - `InAppChannel`: `key = "in_app"`; `deliver(...)` defined per contract (not exercised in Slice 1 — in-app is the local store; row creation lives in `notify()`). Registered in `providers.py`: `extensions.register("core.notification_channels", InAppChannel(), "core")`.
  - `service.notify(user_ids: Iterable[UUID], kind: str, context: dict | None = None, *, link: str = "") -> list[Notification]`: resolves `get_kind(kind)`; `effective = kind.default_channels` (Slice 1 — no prefs/tenant-config yet); if `"in_app"` is among effective **and** present in `{c.key for c in contributors("core.notification_channels")}`, render `title`/`body` via Django `Template(...).render(Context(context))` and bulk-create one `Notification` per user_id; empty `user_ids` → `[]`. Unknown kind → `KindError`.
  - `queries.list_for_user(user_id, *, limit, cursor)` → `paginate(Notification.objects.filter(user_id=…), limit=limit, cursor=cursor, order_by="-created_at")`.

- [ ] **Step 1: Failing tests** — `tests/test_notify_inapp.py`:
  - `test_notify_creates_inapp_rows`: `notify([u1,u2], "core.role_changed", {"role":"Manager"})` → 2 rows, titles rendered, `read_at is None`.
  - `test_notify_unknown_kind_raises` → `KindError`.
  - `test_notify_empty_recipients_noop` → `[]`, 0 rows.
  - `test_inapp_channel_registered`: under a tenant, `"in_app" in {c.key for c in contributors("core.notification_channels")}`.

- [ ] **Step 2: Run, fail.**

- [ ] **Step 3: Implement** `channels.py`, `providers.py` (ensure imported by `apps.ready()`), `service.py`, `queries.py`.

- [ ] **Step 4: Run, pass** — `uv run pytest tests/test_notify_inapp.py -v`.

- [ ] **Step 5: Commit** — `feat: in-app channel + notify()`.

## Task 5: `core.role.changed` handler (event → notification)

**Files:**
- Modify/Create: `easybiz/core/notifications/handlers.py`
- Test: `tests/test_notifications_handler.py`

**Interfaces:**
- Consumes: events dispatch (`@subscribe`), `notify()`, `UserRole` (`easybiz.core.iam.models`).
- Produces: `@subscribe("core.role.changed")` handler `notify_role_changed(event)` — reads `event["payload"]["role"]`, finds distinct `user_id`s via `UserRole.objects.filter(role__name=role).values_list("user_id", flat=True)`, calls `notify(user_ids, "core.role_changed", {"role": role})`. Idempotency rides on the events inbox ledger (`InboxProcessed`), so a re-dispatch of the same event does not re-run the handler.

- [ ] **Step 1: Failing tests** — `tests/test_notifications_handler.py`:
  - `test_role_changed_notifies_holders`: assign `role` to `u1`; `events.publish("core.role.changed", {"role": role})` then `dispatch_pending()` → `u1` has 1 `core.role_changed` notification.
  - `test_redispatch_is_idempotent`: `dispatch_pending()` twice for the same event → still exactly 1 notification.

- [ ] **Step 2: Run, fail.**

- [ ] **Step 3: Implement** the handler (ensure `handlers` imported by `apps.ready()`).

- [ ] **Step 4: Run, pass** — `uv run pytest tests/test_notifications_handler.py -v`.

- [ ] **Step 5: Commit** — `feat: notify role holders on core.role.changed`.

## Task 6: REST — list / read / read-all

**Files:**
- Create: `easybiz/core/notifications/api.py` (`router`), `schemas.py` (`NotificationOut`, `NotificationPage`)
- Modify: `easybiz/core/api/__init__.py` (mount `api.add_router("/core/notifications", notifications_router)`)
- Modify (writes): add `commands.mark_read(user_id, notif_id)`, `commands.mark_all_read(user_id)` in `easybiz/core/notifications/commands.py`
- Test: `tests/test_notifications_api.py`

**Interfaces:**
- Consumes: `queries.list_for_user`, `JWTAuth` (the tenant API's existing auth — `request.auth.id` is the caller user id), `paginate`.
- Produces endpoints (auth = the standard tenant `JWTAuth`, **no extra permission** — a user always reads their own):
  - `GET /api/core/notifications?limit&cursor` → `{items: NotificationOut[], next_cursor}` scoped to `request.auth.id`. Add `?unread=true` filter + the unread `count` is derivable; also `GET /api/core/notifications/unread-count` → `{count}`.
  - `POST /api/core/notifications/{id}/read` → stamps `read_at` **only if** the row belongs to the caller (else 404). Returns `NotificationOut`.
  - `POST /api/core/notifications/read-all` → stamps `read_at=now()` on the caller's unread rows; returns `{updated: N}`.
  - `NotificationOut`: `id, kind, title, body, link, data, created_at, read_at`.

- [ ] **Step 1: Failing tests** — `tests/test_notifications_api.py` (reuse `_add_user`/`_get`/`_post` helpers pattern):
  - `test_list_returns_only_callers`: seed notifications for `u1` and `u2`; `GET` as `u1` → only `u1`'s.
  - `test_read_marks_read`: `POST /{id}/read` as owner → `read_at` set; `GET` reflects it.
  - `test_read_others_notification_is_404`: `u2` tries to read `u1`'s notification → 404, unchanged.
  - `test_read_all`: two unread for `u1` → `read-all` → `{updated:2}`, both read.
  - `test_unread_count`.
  - `test_list_paginates`: >limit rows → `next_cursor` works.

- [ ] **Step 2: Run, fail.**

- [ ] **Step 3: Implement** `schemas.py`, `commands.py`, `api.py`; mount the router.

- [ ] **Step 4: Run, pass** — `uv run pytest tests/test_notifications_api.py -v`.

- [ ] **Step 5: Commit** — `feat: notifications REST (list/read/read-all/unread-count)`.

## Task 7: Frontend — real bell (replace faked aggregates), polling

**Files:**
- Regenerate: `frontend/packages/api-client/src/generated/*` (orval) — new hooks for the notifications endpoints
- Rewrite: `frontend/apps/shell/src/routes/home/notifications.ts` (`useNotifications`)
- Modify (if needed): `frontend/apps/shell/src/app/AppLayout.tsx` (bell wiring stays; ensure read-on-open / mark-read calls)
- Test: `frontend/apps/shell/src/routes/home/notifications.test.ts(x)`, update `AppLayout.test.tsx` mock

**Interfaces:**
- Consumes: generated hooks `useEasybizCoreApiNotifications*` (list, unread-count, read, read-all).
- Produces: `useNotifications()` returns `{ needsYou, updates, unreadCount, markRead, markAllRead }` sourced from the real endpoints; **polling** via `{ query: { refetchInterval: 45000, refetchOnWindowFocus: true } }`; unread count from `/unread-count`; mapping each `NotificationOut` → the `Notification`/`RoutedNotification` shape (route derived from `link`). Selecting an item calls `markRead(id)` then navigates to `link`.

- [ ] **Step 1: Regenerate the client** — run the api-client orval generate script against the running backend's OpenAPI; verify the new notifications hooks exist. (Backend must expose the Task 6 routes.)

- [ ] **Step 2: Write the failing test** — `notifications.test.ts(x)`: mock the generated hooks to return sample notifications + unread count; assert `useNotifications()` maps them into `needsYou`/`updates`/`unreadCount` and that `markRead`/`markAllRead` call the mutations. (RED: hook still reads the old aggregates.)

- [ ] **Step 3: Run, fail** — `bun run --filter '@easybiz/shell' test -- --run notifications`.

- [ ] **Step 4: Implement** the rewrite; update `AppLayout.test.tsx` mock for the new hook surface.

- [ ] **Step 5: Run** — `bun run --filter '@easybiz/shell' test -- --run notifications AppLayout` → PASS; `bun run --filter '@easybiz/shell' typecheck` → clean.

- [ ] **Step 6: Commit** — `feat: wire the notification bell to the real backend (polling)`.

---

## Self-review notes

- **Spec coverage (Slice 1 bullet):** models ✓ (T2), kind registry ✓ (T3), `NotificationChannel` + extension point ✓ (T1), `InAppChannel` ✓ (T4), `notify()` ✓ (T4), a real event handler ✓ (T5), REST list/read/read-all ✓ (T6), bell swap ✓ (T7). Excluded items (delivery table, email, worker, config, prefs, templates, scheduling, digests) are later slices — not in this plan.
- **Type consistency:** `NotificationChannel.key` (str) used by `notify()` channel resolution (T4) and registered in T1/T4; `NotificationOut` fields mirror the `Notification` model (T2/T6); `notify()` signature stable across T4/T5.
- **Review Focus → tests:** isolation + read-authz (T6 `test_list_returns_only_callers`, `test_read_others_notification_is_404`); core-contributor regression (T1 both tests + demo tests); idempotent handler (T5 `test_redispatch_is_idempotent`); unknown/empty (T4). All pinned to owning tasks.
- **No security-sensitive secrets/auth in this slice** (those are Slices 2 & 5) — so no pre-PR security review gate here beyond the isolation/authz tests; Slices 2 and 5 carry the security review.

# Notifications Slice 3b — Templates + Admin UIs + Cadence Selector

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Let tenant admins (a) configure their notification channels and (b) override notification templates from the UI, and let users pick a digest cadence. Completes the F9 UI surface left deferred by Slices 2–4.

**Architecture:** A new per-tenant `notif_template` table holds `(kind, channel, locale)` subject/body overrides; a `render_for(kind, channel, context)` resolver returns the override when present, else the code-default `NotificationKind` templates, and `notify()`/`send_tenant`/`send_system` render through it. A `core.notification.manage`-gated template API joins the existing channel-config API (Slice 2). A new `/notifications` admin screen (in the Company nav) hosts channel config + template editing; the Account→Notifications screen gains the digest-cadence control.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Templates; the deferred admin UIs + cadence selector). Builds on Slices 1–5 (merged).

## Global Constraints

- Backend tests on **real PostgreSQL**; email via `locmem`. House style: `queries.py`/`commands.py`/thin `api.py`; `DomainError`; **minimal inline comments**; imports at top.
- Templates are per-tenant override rows; **defaults stay in code** (`NotificationKind`) — a missing override falls back to the kind default; missing locale falls back to the default locale (`""`).
- Channel config secrets remain **write-only** (Slice 2) — the admin UI never displays a stored secret, only `configured: yes/no`. The template/channel-config API + screen are gated by `core.notification.manage`.
- Frontend: `@easybiz/ui` from source; regen the orval client after the template API exists; new route registered in `routes.tsx` + `ROUTE_META`; nav entry via backend `CORE_MENU`.

## Review Focus

- **Template resolution:** `render_for` returns the override when a row exists for `(kind, channel)`, else the kind default; an override for one channel doesn't affect another; context renders safely (autoescape off, stored-as-data) (Task 1).
- **Secret never shown:** the admin screen's channel form shows only `configured` state; submitting with an empty secret field does NOT wipe an existing secret (Task 3) — PUT semantics must preserve a secret when none is entered.
- **AuthZ:** template API + `/notifications` screen gated by `core.notification.manage`; a user without it gets 403 / no nav entry (Task 2/3).
- **No render regression:** existing notifications (no overrides) render exactly as before (Task 1 keeps Slices 1–5 tests green).

---

## Task 1: `notif_template` + `render_for` resolver

**Files:** `models.py` (+migration), `service.py`, `queries.py`; Test `tests/test_notif_templates.py`

**Interfaces — Produces:**
- `NotificationTemplate` model (`db_table="notif_template"`): `kind`, `channel`, `locale` (default `""`), `subject`, `body`, `updated_at`; `unique_together=(kind, channel, locale)`.
- `queries.get_template(kind, channel, locale="") -> NotificationTemplate | None` (exact, else locale `""` fallback).
- `service.render_for(kind_key, channel, context) -> tuple[str, str]`: if an override row exists, render its `subject`/`body`; else render the kind's `title_template`/`body_template` (via `_render`, autoescape off).
- `notify()` renders **once per channel** (context is constant across recipients): `rendered = {ch: render_for(kind, ch, context) for ch in spec.allowed_channels}`; in-app uses `rendered["in_app"]`, each async delivery uses `rendered[channel]`. `send_tenant`/`send_system` use `render_for(kind, "email", context)`.

- [ ] Step 1: Failing tests — `render_for` returns the kind default when no override; returns the override subject/body (rendered with context) when a row exists; an `email` override doesn't change the `in_app` render; `notify()` with an email override enqueues a delivery whose payload uses the overridden subject.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_notif_templates.py -v`
- [ ] Step 3: Add model (+`makemigrations notifications`), `get_template`, `render_for`; switch `notify()`/`send_tenant`/`send_system` to `render_for`.
- [ ] Step 4: Run → PASS (Slices 1–5 notification tests still green — no-override behavior unchanged).
- [ ] Step 5: Commit `feat: per-tenant notification templates + render_for resolver`.

## Task 2: Template API + nav entry

**Files:** `schemas.py`, `commands.py`, `queries.py`, `api.py`, `easybiz/core/iam/service.py` (`CORE_MENU`); Test `tests/test_notif_templates_api.py`

**Interfaces:**
- Produces (auth = `perm("core.notification.manage")`):
  - `GET /api/core/notifications/templates` → for each `(kind, channel in kind.allowed_channels)`: `{kind, channel, subject, body, overridden: bool}` (override value if present, else the code default + `overridden=false`).
  - `PUT /api/core/notifications/templates/{kind}/{channel}` (`{subject, body}`) → upsert the override; returns the row.
  - `DELETE /api/core/notifications/templates/{kind}/{channel}` → remove the override (revert to default); 204.
- `CORE_MENU` gains `{"label": "Notifications", "route": "/notifications", "permission": "core.notification.manage"}`.

- [ ] Step 1: Failing tests — GET lists kind/channel rows with defaults + `overridden=false`; PUT then GET shows the override + `overridden=true`; DELETE reverts; all three 403 without `core.notification.manage`; `/auth/me` menu includes `/notifications` for a holder and omits it otherwise.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement schemas, commands (`set_template`/`delete_template`), queries (`template_catalog`), API routes, `CORE_MENU` entry.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: notification template API + Notifications nav entry`.

## Task 3: Notification admin screen (channel config + templates)

**Files:** regen `api-client`; create `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.tsx` + a small `notificationsAdmin.ts` (hooks wrappers if needed); register route in `frontend/apps/shell/src/app/routes.tsx`; add `/notifications` to `ROUTE_META` in `menuToNav.ts`; Test `NotificationsAdmin.test.tsx`

**Interfaces:**
- Consumes: generated hooks for `GET/PUT /channels` (Slice 2) + `GET/PUT/DELETE /templates` (Task 2).
- Produces: a `/notifications` page (rendered only when the menu includes it, i.e. the user has `core.notification.manage`), with two cards:
  - **Channels:** per channel — an enable toggle + config fields (host/port/from/username) + a write-only secret field (placeholder shows `configured`; **empty secret on save preserves the existing one** — only send `secret` when the field is non-empty). Save → `PUT /channels/{channel}`.
  - **Templates:** per `(kind, channel)` — editable subject/body (prefilled from GET, showing default or override), Save → `PUT /templates/...`, "Reset to default" → `DELETE`.

- [ ] Step 1: Regen client (`refresh-schema` + `generate`) — Task 2 routes must exist.
- [ ] Step 2: Failing test — mock the hooks; the screen renders a channel row with an enable toggle + a secret field, and a template row with subject/body; saving a channel with an empty secret field omits `secret` from the PUT body; editing + saving a template calls the template PUT. (RED: component doesn't exist.)
- [ ] Step 3: Run → FAIL. `bun run --filter '@easybiz/shell' test -- --run NotificationsAdmin`
- [ ] Step 4: Implement the screen + route + `ROUTE_META` (icon from `navIcons`, order in the Company block).
- [ ] Step 5: Run → PASS + `typecheck`; add a `routes.tsx` resolution test entry if the routes test enumerates core routes.
- [ ] Step 6: Commit `feat: notification admin screen (channels + templates)`.

## Task 4: Cadence selector in Account → Notifications

**Files:** `frontend/apps/shell/src/routes/account/AccountNotifications.tsx`; Test extend `AccountNotifications.test.tsx`

**Interfaces:**
- Consumes: the Slice-4 `cadence` field on preferences + `digestable` on `/kinds`.
- Produces: in the preferences matrix, for each **digestable** kind row, a cadence `Select` (Immediate / Hourly / Daily) bound to that row's `cadence`; changing it is saved via the same `PUT /preferences` (carrying `cadence` per item). Non-digestable rows show no cadence control. The default (`*`) row gets a cadence select too (the user-wide default).

- [ ] Step 1: Failing test — a digestable kind row renders a cadence Select; changing it PUTs the item with the new `cadence`; a non-digestable kind shows no cadence control.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (extend the row model to carry cadence + a Select column shown when `digestable`).
- [ ] Step 4: Run → PASS + `typecheck`.
- [ ] Step 5: Commit `feat: digest cadence selector in notification preferences`.

---

## Self-review

- **Spec coverage:** per-tenant template overrides + resolver ✓ (T1), template API ✓ (T2), channel-config + template admin UI ✓ (T3), cadence selector ✓ (T4). Completes the deferred F9 UI.
- **Type consistency:** `render_for` (T1) used by `notify`/`send_*`; `get_template` (T1) ↔ template API (T2); generated hooks (T2/Slice-2) ↔ the admin screen (T3); `cadence`/`digestable` (Slice 4 API) ↔ cadence selector (T4).
- **Review Focus → tests:** render resolution + no-override regression (T1), secret-preserve-on-empty + authz (T3/T2), menu gating (T2). Pinned.
- **Security note:** no new secret-at-rest mechanism (reuses Slice-2 crypto); the one sensitive behavior is "empty secret preserves existing" (T3) — covered by a test. A light whole-branch review at the end; no separate security review needed (no new crypto/auth).

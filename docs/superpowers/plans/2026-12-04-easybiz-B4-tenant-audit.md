# B4 — Tenant admin: Audit log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-admin **Audit log** screen (`Company / Audit log`) — a read-only list of audit events with client-side search, a row-detail panel, and Copy-as-JSON. Mirrors the platform audit screen (A5).

**Architecture:** Frontend + a one-line nav entry. `GET /audit` + hook already exist. Actor UUIDs are resolved to emails via the users list when readable; otherwise shown raw.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (B4) + `frontend/design-notes/tenant-admin-and-account.md` §Audit log + the platform `frontend/apps/shell/src/platform/AuditLog.tsx` as the structural template.

## Global Constraints
- **Backend facts (verified; NO new endpoint):** `GET /api/core/audit?limit=` → `AuditOut[] {at: string, actor_id: string|null, action: string, entity: string, entity_id: string}` (guard `core.audit.read`; newest-first; `limit` capped at 200). Hook `useEasybizCoreApiCoreRoutesListAudit` (params `{limit?}`).
- **Design-only (omit, don't fake — same as A5):** IP, Request ID, the before/after CHANGE diff, and keyset Newer/Older — none are in `AuditOut`. The design's filters (Area/date) → the DataGrid client-side search/sort over the newest ≤200 rows.
- **Actor resolution:** resolve `actor_id` → a user email via `useEasybizCoreApiCoreRoutesListUsers` (gated on `hasPermission('core.user.read')`, query `enabled` so it doesn't 403 without it); fall back to the raw `actor_id`, and "—" when null (a system/unattributed action). Do NOT 403-spam.
- Nav gate: **`core.audit.read`** (confirm it's the audit permission in `core_permissions.py`; there's only `core.audit.read`). Whole screen manage… actually read-only — gated on `core.audit.read` at the route.
- House rules: list primary action slot (none here — read-only); the row-detail opens a **SidePanel**; no destructive actions. Case-insensitive FS filename rule (`auditAdmin.ts` + `AuditLog.tsx`). Terse docstrings, imports at top, no `any`/`@ts-ignore`.
- No separate security review (read-only, no new authz; FE consumes an existing `core.audit.read`-guarded endpoint; menu reuses the reviewed `CORE_MENU` pattern).
- Gate: backend `uv run pytest` (menu); frontend typecheck ×3 + tests + `bun run --filter @easybiz/shell build`.

## Review Focus
- **Actor fallback** — a null `actor_id` renders "—"; an unresolved id (no users loaded / not in the map) renders the raw id, not a crash → Task 2 test.
- **No `core.user.read` → graceful** — the users query is disabled; actors show raw ids, no 403 → Task 2 test.
- **Copy as JSON** — copies the row's fields (guarded clipboard try/catch); never throws → Task 2 test.
- **Timestamp** — `at` renders readable; invalid/missing falls back without "Invalid Date" → Task 2 test.
- **Empty / search** — empty list → EmptyState; search narrows across actor/action/entity → Task 2 test.

---

### Task 1: Core menu — "Audit log" entry
**Files:** `easybiz/core/iam/service.py` — append `{"label":"Audit log","route":"/audit-log","permission":"core.audit.read"}` to `CORE_MENU`. Test in the menu/me module (mirror the API-keys-entry test).
- [ ] Failing test: a user with `core.audit.read` gets `{module:"core",label:"Audit log",route:"/audit-log"}` from `/api/auth/me`; without it, not; the other core + module entries unaffected; update the exact-content `menu_for` assertion.
- [ ] FAIL → implement → PASS (full suite). Commit "Core menu: add Audit log entry (core.audit.read)".

---

### Task 2: Audit log screen
**Files:**
- Create: `frontend/apps/shell/src/routes/audit/auditAdmin.ts` — `useAuditLog(limit=100)` (wraps ListAudit); `useActorEmails(enabled)` (wraps ListUsers, `enabled`-gated) → a `Map<id,email>` helper; `formatAuditTime(iso)` (readable date+time, falls back to raw); `auditTarget(row)` (`entity` + short `entity_id`); `auditRowJson(row)` (stable JSON string for Copy).
- Create: `frontend/apps/shell/src/routes/audit/AuditLog.tsx` — PageHeader "Audit log"; a DataGrid: TIME (`formatAuditTime`, sortable on `at`), ACTOR (resolved email or raw id or "—"; `filterValue`), ACTION (`action`, mono, `filter: 'select'`), TARGET (`auditTarget`). `searchPlaceholder` over actor/action/target. Row click → a detail **SidePanel** showing all fields (time, actor, action, entity, entity_id) + a **Copy as JSON** button (guarded clipboard). Loading/empty states.
- Modify: `frontend/apps/shell/src/app/routes.tsx` — `/audit-log` → `<AuditLog/>`.
- Test: `AuditLog.test.tsx` + `auditAdmin.test.ts`.
- [ ] Failing tests: lists events (time/actor/action/target); actor resolves to email when the users map has it, falls back to the raw id otherwise, "—" when actor_id null; without `core.user.read` the users query is disabled (assert it isn't called / is disabled) and actors show ids; search narrows; row click opens the detail panel; Copy as JSON writes the row's JSON (mock clipboard); empty → EmptyState; `formatAuditTime`/`auditTarget`/`auditRowJson` unit cases.
- [ ] FAIL → implement → PASS (full frontend suite). Commit "Add tenant Audit log screen".

---

## Notes for the executor
- One PR (`b4-tenant-audit`): BE menu line (Task 1) first, then the screen (Task 2).
- Structural template: the platform `apps/shell/src/platform/AuditLog.tsx` (same DataGrid + detail shape) — adapt it; the tenant differences are the actor resolution + Copy-as-JSON + the tenant hook/DTO.
- Omit IP/Request ID/change-diff/keyset (design-only, no backing) — like A5.
- The detail panel has NO change-diff (the backend stores no before/after) — show the available fields + Copy as JSON instead.

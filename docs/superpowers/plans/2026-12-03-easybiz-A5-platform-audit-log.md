# A5 — Platform Audit log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the platform **Audit log** screen (`/audit-log`) — a read-only DataGrid of platform operator actions from `/api/platform/audit`, with search + per-column filters.

**Architecture:** One screen on `DataGrid` (client-side filter/sort/virtualize over the fetched rows, like the other platform tables). Read-only; no writes, no auth change.

**Tech Stack:** React 18 + TS strict + TanStack Query + `@easybiz/ui` (DataGrid) + the generated platform client.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (backlog A5) + `frontend/design-notes/platform-admin.md` screen 6.

## Global Constraints
- Hook: `useEasybizCorePlatformApiAdminsListAudit` (params `{action?, target?, limit?}`) → `PlatformAuditOut[] { at, actor_email, action, target, detail }`, newest first, `limit` capped at 200 server-side.
- **Design-only (no backend) — omit, don't fake:** the keyset **Newer/Older** pagination (backend has `limit` only, no cursor) and the **REQUEST ID** column (`PlatformAuditOut` has no `request_id`). Fetch up to `limit` (200) newest-first and let the DataGrid handle exploration; the "Last 7 days"/"Tenant: All" filter chips are design-only — the DataGrid search + column filters cover filtering.
- `detail` is an arbitrary object (`PlatformAuditOutDetail`) — render a compact readable summary (e.g. its values, or a recognizable field), not raw JSON noise.
- Reuse the platform screen conventions (`tenants.ts` hook wrappers, `formatPlatformDate`-style formatting — but audit needs a date+time format). House style: terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines. Read-only → no security review.

## Review Focus
- **Empty / loading** — no audit rows → DataGrid EmptyState; loading → skeleton.
- **Arbitrary `detail`** — a row whose `detail` is `{}`, a string, or a nested object renders without crashing (a sensible summary) → test.
- **Search + columns** — the toolbar search filters across operator/action/target; column filters work → test.
- **Timestamp format** — `at` renders as a readable date+time (e.g. "29 Nov 16:51"), stable (no `new Date()` without a value issue) → test.
- **Not-authed / 401** — handled by the platform ErrorBoundary (the shared throwOnError path) — note it.

---

### Task 1: Audit log screen

**Files:**
- Create: `frontend/apps/shell/src/platform/AuditLog.tsx`
- Modify: `frontend/apps/shell/src/platform/tenants.ts` OR a small `audit.ts` — add `useAuditLog(limit=200)` wrapper + a `formatAuditTime(iso): string` helper ("29 Nov 16:51") + `auditDetailSummary(row): string`.
- Modify: `frontend/apps/shell/src/platform/routes.tsx` — `/audit-log` → `<AuditLog/>` (replace the ComingSoon).
- Test: `AuditLog.test.tsx` (+ the helpers if in a testable module).

**Interfaces:**
- Consumes: `useEasybizCorePlatformApiAdminsListAudit`, `@easybiz/ui` `DataGrid` + `PageHeader`.

- [ ] **Step 1: Write failing tests** — `AuditLog` renders a PageHeader "Platform audit log"; a row per audit entry with TIME (formatted), OPERATOR (actor_email), ACTION (mono), TARGET, and a DETAIL summary; the DataGrid `searchPlaceholder` ("Filter by operator, action, target") narrows rows; sortable ACTION/TIME; empty list → EmptyState; a row with an empty/odd `detail` renders without crashing. `formatAuditTime('2026-11-29T16:51:00Z')` → a readable "29 Nov 16:51"-style string; `auditDetailSummary` turns `{modules:[...]}`/`{}`/etc. into a short string.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the helpers + the screen: `useAuditLog()` (limit 200), a `DataGrid` with columns TIME/OPERATOR/ACTION(mono)/TARGET/DETAIL (sortable+filterable where sensible; `searchPlaceholder`), loading/empty states. No Newer/Older, no REQUEST ID. Route it in.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add platform Audit log screen".

---

## Notes for the executor
- Read-only. The backend returns newest-first (limit ≤200); the DataGrid does the client-side search/sort/filter/virtualization — no server pagination to wire.
- Omit the design's Newer/Older + REQUEST ID (not backed). The "Last 7 days"/"Tenant" chips are design-only; the search + column filters cover it.
- `detail` is untyped-ish (`PlatformAuditOutDetail`) — summarize it defensively (handle object / empty / primitive).
- Reuse the platform conventions; this is the last platform console screen (A6 Module catalog stays deferred).

# C1 — Home dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the placeholder Home (menu quick-links) with the designed **dashboard**: *Needs you · Your week · Company · Recent activity* — permission- and module-adaptive, fed by two new backend aggregate endpoints.

**Architecture:** Two paired PRs. **BE PR**: a timesheets aggregate `GET /api/timesheets/summary` (the caller's current-week day breakdown + draft/rejected counts, and — for approvers only — review-queue totals) and a core aggregate `GET /api/core/home` (company counts + recent activity, each field gated by the caller's permissions). **FE PR**: a composed Home screen that calls `/core/home` always and `/timesheets/summary` only when the timesheets module is enabled, rendering each card only when its data/permission is present.

**Tech Stack:** Backend — Django 6.1 + django-tenants + django-ninja + Postgres (tests on real Postgres). Frontend — Bun + Vite + React 18 + TS strict + React Router v7 + TanStack Query + orval + `@easybiz/ui`; Vitest/RTL.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (Phase C · C1) + `frontend/design-notes/tenant-admin-and-account.md` → the "Home" section.

## Global Constraints

- House style: no module docstrings; terse one-line docstrings; minimal comments; imports at top.
- Backend tests on **real PostgreSQL** (no SQLite/mocks). Frontend gate: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`, all green. Regenerate the api-client after the BE PR merges before/within the FE PR.
- `gh auth switch --user ImranZahoor` before PR create. NO co-author/attribution/emoji lines. Branch off `main`; commit/push only when the controller says so.
- The two endpoints are **read-only aggregates**; both must **permission-gate per field/section** (never leak admin counts or audit lines to a user who lacks the permission). Light security review of the gating before the BE PR.
- Home is the index route (`/`) — available to every authed user; no permission gate on Home itself. Cards appear only when their data is present.

## Review Focus

- **A plain employee (no admin perms, approver=no) opens Home** → sees only *Your week*; `/core/home` returns `users_count: null`, `apikeys_count: null`, `recent_activity: []`, and NO review section — the Company and Recent-activity cards and the Needs-you card must not render, and no 403 is triggered. (T2 + T3 tests.)
- **Timesheets module disabled** → Home must not call `/timesheets/summary` and must not render the week/needs-you cards; the admin cards still work. (T3 test.)
- **Week boundary / empty week** → "Your week" spans Mon–Sun of the caller's current week using the tenant's local date; a week with no entries shows all days empty, `total_hours: 0`, `draft_count: 0` (no crash, no NaN). (T1 + T3 tests.)
- **Mixed statuses in one day** → a day with e.g. one rejected + one approved entry reports both in its per-status counts so the FE can surface the rejection; hours sum across all that day's entries. (T1 test.)
- **Decimal hours** → hours are `DecimalField`; sums serialize as plain numbers (e.g. `7.5`), never a Decimal string or precision artifact, in both `my_week.total_hours` and `review.waiting_hours`. (T1 test.)

---

## File Structure

**Backend:**
- Modify `easybiz/modules/timesheets/queries.py` — add `week_summary`, `rejected_count`, `review_totals`.
- Modify `easybiz/modules/timesheets/schemas.py` (or wherever timesheets DTOs live — confirm; `EntryOut` is defined there) — add the summary DTOs.
- Modify `easybiz/modules/timesheets/api.py` — add `GET /summary`.
- Modify `easybiz/core/api/types.py` — add `HomeOut`.
- Modify `easybiz/core/api/core_routes.py` — add `GET /home`.
- Reuse: `easybiz/core/iam/service.py` (`has_permission`/`permissions_for`), the audit service (recent list, as `list_audit` uses), the module registry/`state.enabled_module_ids` (module counts), core users + apikeys services (counts).
- Tests: the timesheets API test module + the core API test module (match existing layout).

**Frontend:**
- Rewrite `apps/shell/src/routes/Home.tsx` (currently quick-links) into the dashboard.
- Create `apps/shell/src/routes/home/homeData.ts` — the query hooks (`useHomeSummary` for `/core/home`; `useTimesheetsSummary` for `/timesheets/summary`, enabled only when the module is on) + any view helpers (week-day model, status→style).
- Create card components under `apps/shell/src/routes/home/` (`NeedsYouCard`, `YourWeekCard`, `CompanyCard`, `RecentActivityCard`) or keep them as local components in `Home.tsx` — implementer's call; keep each focused.
- Tests: `Home.test.tsx` (rewrite) + any card tests.

---

## Task 1: Timesheets summary endpoint

**Files:** Modify `modules/timesheets/queries.py`, `modules/timesheets/schemas.py`, `modules/timesheets/api.py`; test in the timesheets API test module.

**Interfaces:**
- Produces: `GET /api/timesheets/summary` (auth=authenticated), response `TimesheetsSummaryOut`:
  - `my_week: { start: date, end: date, total_hours: float, draft_count: int, days: [{ date: date, hours: float, draft: int, submitted: int, approved: int, rejected: int }] }` — the caller's entries for the current week (Mon–Sun, tenant-local date), one `days` entry per calendar day (7), per-status counts + summed hours.
  - `my_rejected_count: int` — count of the caller's entries in status rejected (all-time, not just this week — the "fix your rejected entry" nudge).
  - `review: { waiting_count: int, waiting_hours: float, people: int } | null` — over ALL submitted entries; `null` unless the caller has `timesheets.entry.approve`.
- Consumes: `request.auth.id`, `_can_approve(request)` (already in `api.py`), the `Entry` model + `EntryStatus`.
- Query helpers in `queries.py`: `week_summary(user_id, start, end)`, `rejected_count(user_id)`, `review_totals()` (count, `Sum('hours')`, `Count('user_id', distinct=True)` over submitted).

- [ ] **Step 1: Write failing tests** (real Postgres): (a) a user with entries Mon 8h approved, Tue 7.5h with one rejected+one approved, Wed 6h submitted, two Thu drafts → `my_week.total_hours == 21.5`, `draft_count == 2`, the Tue day has `rejected >= 1 and approved >= 1` and its `hours` sums both, 7 day rows spanning Mon–Sun; (b) an approver → `review` = totals over all submitted entries (count, hours sum as a number, distinct people); a non-approver → `review is None`; (c) a user with no entries this week → all days empty, `total_hours == 0`, `draft_count == 0`.
- [ ] **Step 2: Run, confirm fail** (route 404 / helpers missing).
- [ ] **Step 3: Implement** the helpers (use `timezone.localdate()` for "today"; Monday as week start) + DTOs + route. Coerce `Sum` results (`None`→0) and Decimals to float in the DTO.
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: GET /timesheets/summary (my week + review totals)`).

## Task 2: Core home endpoint

**Files:** Modify `core/api/types.py` (`HomeOut`), `core/api/core_routes.py` (route); test in the core API test module.

**Interfaces:**
- Produces: `GET /api/core/home` (auth=authenticated), response `HomeOut`:
  - `users_count: int | null` — total tenant users if the caller has `core.user.read`, else `null`.
  - `modules_enabled: int`, `modules_total: int` — enabled count vs the full catalog (not permission-gated; not sensitive).
  - `apikeys_count: int | null` — active api keys if the caller has `core.apikey.manage`, else `null`.
  - `recent_activity: list[AuditOut]` — the most recent audit rows (limit 6) if the caller has `core.audit.read`, else `[]`.
- Consumes: `iam.permissions_for`/`has_permission` for gating; the same data sources `list_users`/`list_apikeys`/`list_modules`/`list_audit` already use (counts via `.count()`, not fetching full rows); `AuditOut` (reuse the existing schema).

- [ ] **Step 1: Write failing tests** (real Postgres): (a) an admin (has user.read + apikey.manage + audit.read) → `users_count`, `apikeys_count` are real integers, `recent_activity` non-empty after some audited action, `modules_enabled <= modules_total`; (b) a plain user lacking those perms → `users_count is None`, `apikeys_count is None`, `recent_activity == []`, while `modules_enabled`/`modules_total` are still populated.
- [ ] **Step 2: Run, confirm fail** (route 404).
- [ ] **Step 3: Implement** the route with per-field gating via `has_permission(perms, …)`. Counts via `.count()`.
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: GET /core/home (company counts + recent activity, permission-gated)`).

> After Task 2: **light security review** of the per-field gating (no admin count / audit line leaks to an unprivileged caller), then open the BE PR, merge, and **regenerate the api-client** so the FE sees `TimesheetsSummaryOut`, `HomeOut`, and the two hooks.

## Task 3: Home dashboard (frontend)

**Files:** Rewrite `apps/shell/src/routes/Home.tsx`; create `apps/shell/src/routes/home/homeData.ts` + card components; rewrite `Home.test.tsx` + card tests.

**Interfaces:**
- Consumes: the generated hooks for `/core/home` and `/timesheets/summary`; `useAuth().me`; `useEasybizCoreApiCoreRoutesContext` (for `enabled_modules`) as `AppLayout` already uses; `@easybiz/ui` (`PageHeader`, `Button`, `StatusChip`/`Badge`, `Skeleton`, `Alert`, `EmptyState`). Follow existing screens for query/error patterns.
- Produces: `Home` (the index route element) + `routes/home/homeData.ts` hooks/helpers.

- [ ] **Step 1: Write failing tests** (RTL; mock the two home hooks + `useAuth` + the context hook): (a) an approver with a populated week → *Needs you* ("N entries waiting · X.X h from P people", links to `/timesheets/review`) and *Your week* (total + 7 day cells with status styling, "Submit N drafts" when `draft_count>0`) render; (b) a plain employee (review null, `users_count`/`apikeys_count` null, `recent_activity` empty) → ONLY *Your week* renders, no Company/Recent-activity/Needs-you; (c) timesheets disabled (not in `enabled_modules`) → the timesheets hook is not enabled and the week/needs-you cards don't render; (d) `my_rejected_count>0` → a warn "Fix" nudge appears linking to `/timesheets`.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** `homeData.ts` (the two hooks — the timesheets one `enabled` only when `enabled_modules` includes `timesheets`; a week-day view model mapping per-status counts → a cell state with the precedence rejected > submitted > draft > approved > empty, and the status→Tailwind style) and `Home.tsx`: `PageHeader` (today's date + "Home" + "Log time"→`/timesheets`), then the cards each rendered only when their data/permission is present. Loading → skeletons; a fully-empty Home (plain user, no timesheets) → a simple welcome/EmptyState. Links: Needs-you→`/timesheets/review`, week→`/timesheets`, Company stats→their screens, Recent activity→`/audit-log`.
- [ ] **Step 4: Run, confirm pass + full gate** (`typecheck` ×3 + `test` + shell `build`).
- [ ] **Step 5: Commit** (`feat: composed Home dashboard (needs-you, your week, company, recent activity)`).

> After Task 3: open the FE PR; controller runs a whole-branch review before handing it over.

---

## Notes / calls
- **Two endpoints, not one composite** — keeps core free of timesheets knowledge; the FE composes, and the timesheets card set simply disappears when the module is off. A future module could add its own Home contribution the same way.
- **Per-field gating over 403-juggling** — `/core/home` returns `null`/`[]` for sections the caller can't see, so the FE never calls an admin-only endpoint it would get 403 from.
- **"People" is a distinct-user count**, not names (design says "from 5 people").
- **Week = Monday–Sunday, tenant-local date** (`timezone.localdate()`), matching the design's "23–29 Nov" Mon-start range.
- Not building: the notifications bell/panel (deferred/sample); the TimeGrid (that's C2) — Home's week card links to the existing My time screen.

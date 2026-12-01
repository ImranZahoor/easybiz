# A1 — Platform Tenants List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the platform console's "Tenants — coming soon" placeholder with the real Tenants list screen — tabs + filter + DataTable — wired to `/api/platform/tenants` + `/overview`.

**Architecture:** A thin data/helper module over the generated platform hooks + a `TenantsList` screen, mounted at `/tenants` in the platform router (built in A0). Tab filtering is client-side over the single `/tenants` list; tab counts come from `/overview`.

**Tech Stack:** React 18 + TS strict + React Router v7 + TanStack Query + @easybiz/ui + the generated platform client in @easybiz/api-client.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (backlog A1); design `frontend/design-notes/platform-admin.md` screen 1 (on PR #36 — specifics inlined below).

## Global Constraints
- Platform screens live under `apps/shell/src/platform/`. Build on A0 (platform shell/router/auth already exist).
- Generated hooks (barrel-exported from `@easybiz/api-client`): `useEasybizCorePlatformApiTenantsListTenants` → `TenantListOut { count, items: TenantOut[] }`; `useEasybizCorePlatformApiTenantsOverview` → `OverviewOut { tenants_total, tenants_active, tenants_suspended, platform_admins, modules_installed }`. `TenantOut { slug, name, schema_name, is_active, created_at, domains: {domain,is_primary}[], modules: {module,status,installed_version}[], member_count }`.
- There is NO "Provisioning" status server-side (synchronous creation) — tabs are **All / Active / Suspended** only (the design's Provisioning tab is design-only; omit).
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **A tenant with no primary domain** (all `is_primary:false`, or empty `domains`) must not crash the PRIMARY DOMAIN cell → Task 1 `primaryDomain` returns `'—'`/undefined-safe; Task 2 renders it.
- **Empty tenant list** (new install) → Task 2 shows an EmptyState, not a blank table.
- **Filter + tab combine** — filtering by text while on the Suspended tab shows only suspended matches → Task 2 test.
- **Tab counts come from /overview, not the filtered rows** (so "Active 3" is right even while viewing All) → Task 2 test asserts counts from overview.
- **List fetch error** (e.g. token expired) surfaces via the platform ErrorBoundary (throwOnError on initial load) rather than a blank page → Task 2 relies on the shared queryClient throwOnError; note it.

---

### Task 1: Tenant data helpers + hooks

**Files:**
- Create: `apps/shell/src/platform/tenants.ts`
- Test: `apps/shell/src/platform/tenants.test.ts`

**Interfaces:**
- Produces: `useTenants()` → the `ListTenants` query; `useTenantOverview()` → the `Overview` query (thin wrappers over the generated hooks). `primaryDomain(t: TenantOut): string` (the `is_primary` domain's `domain`, else the first domain, else `'—'`). `tenantIsActive(t: TenantOut): boolean` (returns `t.is_active`). `formatPlatformDate(iso: string): string` ("02 Sep 2026" — reuse the tenant app's date formatting approach; read how `formatWorkDate` does it in `routes/timesheets/entries.ts`). `filterTenants(items: TenantOut[], query: string): TenantOut[]` (case-insensitive match on name/slug/any domain).

- [ ] **Step 1: Write failing tests** (`tenants.test.ts`): `primaryDomain` returns the primary domain; falls back to first; returns `'—'` for empty domains. `filterTenants` matches on name, slug, and domain, case-insensitive; empty query returns all. `formatPlatformDate('2026-09-02...')` → `'02 Sep 2026'`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `tenants.ts`.** Wrappers call the generated hooks directly. Pure helpers as specified.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add platform tenant data helpers + hooks".

---

### Task 2: Tenants list screen

**Files:**
- Create: `apps/shell/src/platform/TenantsList.tsx`
- Modify: `apps/shell/src/platform/routes.tsx` — `/tenants` → `<TenantsList/>` (replace `ComingSoon`); add `/tenants/:slug` + `/tenants/new` → `ComingSoon` placeholders (detail = A2, wizard = A3).
- Test: `apps/shell/src/platform/TenantsList.test.tsx`

**Interfaces:**
- Consumes: `useTenants`, `useTenantOverview`, `primaryDomain`, `filterTenants`, `formatPlatformDate` (Task 1); `@easybiz/ui` (PageHeader, Tabs, Input/Field, DataTable, StatusChip, Button, EmptyState); `useNavigate`.

- [ ] **Step 1: Write failing tests** (`TenantsList.test.tsx`, mock the two hooks): renders a row per tenant with name+slug, primary domain, module count, a StatusChip (Active vs Suspended), and created date; the tabs show counts from `/overview` (All `tenants_total`, Active `tenants_active`, Suspended `tenants_suspended`); clicking the Suspended tab shows only `is_active:false` rows; typing in the filter narrows rows (and combines with the active tab); a row click navigates to `/tenants/<slug>`; "Create tenant" navigates to `/tenants/new`; an empty `items` renders the EmptyState.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `TenantsList.tsx`.** PageHeader "Tenants" + primary "Create tenant" (`navigate('/tenants/new')`). `Tabs` All/Active/Suspended with counts from overview; local state for the active tab. Filter `Input` "Filter by name, slug, domain" (local state). `DataTable` columns TENANT (name + `font-mono` slug), PRIMARY DOMAIN (`font-mono`, `primaryDomain`), MODULES (`modules.length`, right-align), STATUS (`StatusChip` — map `is_active` → Active else Suspended; read the StatusChip API for the right variant), CREATED (`formatPlatformDate`). Rows = `filterTenants(items, query)` then filtered by the active tab (`All`/`is_active`/`!is_active`). `onRowClick` → `navigate('/tenants/' + slug)`. `loading` → DataTable loading; empty → EmptyState. Wire into `routes.tsx`.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add platform Tenants list screen".

---

## Notes for the executor
- A0's shell/router/auth are in place; this only fills the `/tenants` route (+ adds `/tenants/:slug` and `/tenants/new` placeholders for A2/A3). Do not touch auth/mutator/shell.
- StatusChip's existing variants are tuned for timesheet statuses (draft/submitted/approved/rejected) — for platform Active/Suspended, pick the closest visual (Active ≈ the ink/approved style, Suspended ≈ the warn/rejected style) or pass a className; keep it simple and note the choice.
- No new backend. Read-only screen (no mutations — suspend/resume/delete are A2).

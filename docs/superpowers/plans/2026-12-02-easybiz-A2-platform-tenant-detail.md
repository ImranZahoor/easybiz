# A2 — Platform Tenant Detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the platform **Tenant detail** screen (`/tenants/:slug`) — the first platform *write* screen: rename, suspend/resume, domains (add/remove), modules (enable/disable/remove-data), and the typed-delete side panel — wired to `/api/platform`.

**Architecture:** A `TenantDetail` screen under the platform shell, reading `GET /tenants/{slug}` and calling the platform write hooks (all generated + on main). Mutations invalidate the tenant query (and the list). Destructive actions (remove-module-data, delete-tenant) use the typed-confirm SidePanel. Delete is gated on the tenant being suspended (backend precondition).

**Tech Stack:** React 18 + TS strict + React Router v7 + TanStack Query + @easybiz/ui (DataGrid not needed here — detail is sections/lists) + the generated platform client.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (backlog A2) + `frontend/design-notes/platform-admin.md` screen 2 (tenant detail — inlined below).

## Global Constraints
- Platform screens under `apps/shell/src/platform/`. Reuse the A1 `tenants.ts` helpers (`useTenant` via `useEasybizCorePlatformApiTenantsGetTenant`, `primaryDomain`, `formatPlatformDate`, `tenantIsActive`).
- Generated hooks (barrel-exported): `useEasybizCorePlatformApiTenantsGetTenant` (→ `TenantOut`), `...RenameTenant` (`TenantRenameIn{name}`), `...SuspendTenant`, `...ResumeTenant`, `...DeleteTenant` (query `confirm_slug`), `...AddTenantDomain` (`DomainIn{domain,is_primary?}`), `...RemoveTenantDomain`, `...ModulesEnableTenantModule`, `...ModulesDisableTenantModule`, `...ModulesRemoveTenantModuleData`.
- `TenantOut`: `slug,name,schema_name,is_active,created_at,domains[{domain,is_primary}],modules[{module,status,installed_version?}],member_count`.
- **Backend preconditions (surface, don't fight):** delete requires the tenant be **suspended first** (409 `TenantConflict` if active) AND `confirm_slug === slug`; the primary domain can't be removed; module disable can 409 on a dependency ("Payroll depends on it"). Map these via the platform error envelope.
- Mutations are platform writes — this screen gets a **security review before the PR** (per the authz rule: it performs privileged tenant mutations). House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **Delete gated on suspended** — the "Delete tenant…" control is disabled on an active tenant (hint: "Suspend first"); enabled only when suspended; typed-confirm requires `confirm_slug === slug` → Task 3 test.
- **Primary domain not removable** — the primary domain row has no Remove (or a disabled one with "Can't be removed") → Task 2 test.
- **Module disable dependency 409** — a disable that 409s (dependency) surfaces the envelope detail inline/toast, not a silent no-op → Task 2 test.
- **Mutation invalidation** — after rename/suspend/resume/domain/module change, the detail refetches (and the list is stale-invalidated) so the UI reflects the server → each task.
- **Not-found / 404 tenant** — navigating to an unknown slug surfaces the platform ErrorBoundary (404), not a crash → Task 1 test.

---

### Task 1: Tenant detail — read + header (rename, suspend/resume)

**Files:**
- Create: `apps/shell/src/platform/TenantDetail.tsx`
- Modify: `apps/shell/src/platform/routes.tsx` — `/tenants/:slug` → `TenantDetail` (replace the ComingSoon placeholder).
- Modify: `apps/shell/src/platform/tenants.ts` — add `useTenant(slug)` + `useRenameTenant`/`useSuspendTenant`/`useResumeTenant` thin wrappers (+ a shared `invalidateTenant(slug)` helper or rely on query invalidation).
- Test: `TenantDetail.test.tsx`, `tenants.test.ts` (extend).

**Interfaces:**
- Produces: `useTenant(slug)`, write-hook wrappers. `TenantDetail` screen.
- Consumes: `useParams` (slug), `useTenant`, `@easybiz/ui` (PageHeader, Button, StatusChip, Dialog, Field, Input).

- [ ] **Step 1: Write failing tests** — `TenantDetail` renders the breadcrumb (`Tenants / {slug}`), the name + an Active/Suspended StatusChip, the "{slug} · created {date}" subline, and **Rename** + **Suspend/Resume** buttons; Rename opens a Dialog (name field) → `RenameTenant` → refetch; Suspend → `SuspendTenant` (button becomes Resume when suspended); an unknown slug (GetTenant 404) renders the platform error page. Mock the platform hooks.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.** Header per design screen 2: breadcrumb, title + status chip, subline, Rename (Dialog) + Suspend/Resume. Wire the mutations with query invalidation (refetch the tenant). Route it in.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add platform Tenant detail: read + rename + suspend/resume".

---

### Task 2: Domains + Modules sections

**Files:**
- Modify: `apps/shell/src/platform/TenantDetail.tsx`
- Modify: `apps/shell/src/platform/tenants.ts` — `useAddDomain`/`useRemoveDomain`/`useEnableModule`/`useDisableModule`/`useRemoveModuleData` wrappers.
- Test: `TenantDetail.test.tsx`

- [ ] **Step 1: Write failing tests** — **Domains** section lists each domain; the `is_primary` one shows a Primary chip + "Can't be removed" (no/disabled Remove); others have "Remove…"; "Add domain" opens a form (domain input) → `AddTenantDomain` → refetch; removing a non-primary → `RemoveTenantDomain`. **Modules** section lists each module (name + version + status chip) with Enable/Disable; a disable that 409s (dependency) surfaces the envelope `detail` (inline/toast) without removing the row; enable → refetch. (Remove-data is the typed-confirm in Task 3.)
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** both sections + their mutations (invalidate on success; map 409/envelope errors to inline/toast). Primary-domain remove is absent/disabled.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Tenant detail: domains + modules sections".

---

### Task 3: Destructive — remove-module-data + typed-delete tenant

**Files:**
- Modify: `apps/shell/src/platform/TenantDetail.tsx`
- Test: `TenantDetail.test.tsx`

- [ ] **Step 1: Write failing tests** — a **"Delete tenant" warn panel** ("Removes the tenant, its users and all data."); the **Delete tenant…** button is **disabled while the tenant is Active** (hint "Suspend first"), enabled when **Suspended**. Clicking it opens the typed-confirm **SidePanel**: warn box ("This can't be undone / N users, M modules, K domains are deleted."), "Type {slug} to confirm" input, Delete disabled until the input === slug; confirming calls `DeleteTenant` with `confirm_slug={slug}` → on success navigate back to `/tenants`. Also: a per-module **"Remove data…"** (for a disabled module) opens a typed-confirm SidePanel ("Type {module} to confirm") → `RemoveTenantModuleData`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the delete warn panel + typed-delete SidePanel (gated on suspended + slug match) and the remove-module-data typed-confirm. On delete success → `navigate('/tenants')` + invalidate the list.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Tenant detail: typed-delete + remove-module-data".

---

## Notes for the executor
- The SidePanel typed-confirm pattern already exists in the tenant app (`apps/shell/src/routes/admin/Modules.tsx` remove-data) — reuse the shape (SidePanel + a "type X to confirm" gate + the confirm button disabled until match).
- `member_count`/`modules.length`/`domains.length` feed the delete panel's "N users, M modules, K domains" line.
- Delete's suspend-first gate is BOTH a client disable (better UX) AND server-enforced (the 409) — do both; the client disable is not the security boundary.
- All mutations invalidate the `GetTenant` query (and ideally the tenants list) so the screen reflects the server.
- This screen performs privileged platform mutations → it gets a security review before the PR.

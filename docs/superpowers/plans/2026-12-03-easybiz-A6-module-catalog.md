# A6 — Platform Module catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the platform **Module catalog** screen (`/module-catalog`) — a read-only catalog of every module (code + DB state, per-tenant counts) with **Sync catalog** (safe) and a guarded cross-tenant **Upgrade all tenants** action.

**Architecture:** One screen on `DataGrid` + a row-click detail `SidePanel`, like the other platform screens. Frontend-only — the catalog API (`GET /modules`, `GET /modules/{id}`, `POST /modules/sync`, `POST /modules/upgrade`) and generated hooks already exist. The design's *selective* per-tenant upgrade checklist is intentionally omitted (no backend) — only upgrade-**all** exists; it is guarded by a typed-confirm because it migrates every tenant schema and can't be undone.

**Tech Stack:** React 18 + TS strict + TanStack Query + `@easybiz/ui` (DataGrid, StatusChip, SidePanel, DialogFooter, Field, Input, Alert, Button, PageHeader) + the generated platform client.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (A6 entry + the 2026-12-03 owner decision: build read-only catalog + Sync + upgrade-all with typed-confirm; selective upgrade DEFERRED) + `frontend/design-notes/platform-admin.md` screen 4.

## Global Constraints
- Hooks (generated, from `@easybiz/api-client`): `useEasybizCorePlatformApiModulesListModules` → `ModuleCatalogOut[]`; `useEasybizCorePlatformApiModulesSyncModules` → `ModulesOut`; `useEasybizCorePlatformApiModulesUpgradeModules` → `ModulesOut`. (`GetModule` exists but is unused — the list returns the full `ModuleCatalogOut`, so the detail panel renders from row data.)
- `ModuleCatalogOut { id, name, code_version?: string|null, catalog_version?: string|null, state: string, requires: string[], optional: string[], provides: unknown[], publishes: string[], subscribes: string[], permissions: {code, description}[], tenants_enabled: number, tenants_disabled: number }`.
- **`state` is one of four strings** (from `queries.py:_catalog_view`): `installed` (code==catalog), `upgrade_pending` (catalog differs from code), `not_installed` (code on disk, no catalog row), `missing_code` (catalog row, no code on disk). Map each to a labelled StatusChip (Task 1).
- `code_version` = on-disk manifest; `catalog_version` = DB `Module.version`. Both nullable.
- **`POST /modules/upgrade` migrates EVERY tenant schema synchronously and is NOT reversible.** Its button is gated by a typed-confirm — reuse the `TenantDetail.tsx` typed-delete pattern exactly: `SidePanel` + `onConfirm` passed ONLY when the typed value matches + a HARD internal gate in the handler (early-return unless matched) so Ctrl/Cmd+Enter can't bypass it. `POST /modules/sync` is safe (re-reads manifests, no migrations) → a plain button, no confirm.
- After Sync/Upgrade: invalidate the catalog query (and the overview query if the screen shows counts from it). Surface mutation errors with the existing `handleMutationError`/toast pattern used by Operators/TenantDetail.
- House style: terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict, columns in `useMemo`. Reuse platform screen conventions.
- Gate: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines. Frontend-only, no new authz → no separate security review (the upgrade-all guard is a Task-2 review focus instead).

## Review Focus
- **Upgrade-all cannot fire without the typed match** — clicking the primary with a non-matching (or empty) typed value, including via Ctrl/Cmd+Enter, must NOT call `UpgradeModules` (the exact A2 bypass bug) → Task 2 test (both a disabled-click and a Ctrl+Enter test).
- **`missing_code` / odd state** — a module whose `state` is `missing_code` (or an unrecognized string) renders a sensible chip, not a crash or a blank → Task 1 test.
- **Null versions** — `code_version`/`catalog_version` null (e.g. `not_installed` has no catalog_version; `missing_code` has no code_version) render as "—", not "null"/blank → Task 1 test.
- **Sync/Upgrade error** — a failed `sync`/`upgrade` mutation surfaces an error toast and does not leave the button stuck in a loading state → Task 1/2 test.
- **Header "needs attention" count** — the count badge reflects `upgrade_pending` modules only (matches the design's "badge = count needing attention"), 0 when none → Task 1 test.

---

### Task 1: Read-only catalog — list, state chips, Sync, detail panel

**Files:**
- Modify: `frontend/packages/ui/src/components/StatusChip/StatusChip.tsx` — extend the `Status` union + `labels` + `styles` with the 4 module states: `installed`→"Up to date" (calm: `border border-line bg-surface-subtle text-ink`), `upgrade_pending`→"Upgrade pending" (accent: `border border-accent-line bg-accent-tint text-accent-ink`), `not_installed`→"Available" (muted dashed: `border border-dashed border-line-strong text-muted`), `missing_code`→"Missing code" (warn: `border border-warn bg-warn-tint text-warn-ink`). Update the `StatusChip` doc comment.
- Modify: `frontend/packages/ui/src/components/StatusChip/StatusChip.test.tsx` — assert the 4 new labels render.
- Create: `frontend/apps/shell/src/platform/modules.ts` — `useModuleCatalog()` (wraps ListModules), `useSyncModules()`, `useUpgradeModules()` (used in Task 2); `moduleVersion(v: string | null | undefined): string` ("—" when empty); a `MODULE_CHIP_FALLBACK` approach for an unknown state (render the raw state via a muted chip rather than crash — if StatusChip is union-typed, narrow known states and fall back to a plain muted Badge/span for anything unexpected).
- Create: `frontend/apps/shell/src/platform/ModuleCatalog.tsx` — the screen (Task 2 adds the upgrade action to it).
- Create: `frontend/apps/shell/src/platform/modules.test.ts` + `ModuleCatalog.test.tsx`.
- Modify: `frontend/apps/shell/src/platform/routes.tsx` — `/module-catalog` → `<ModuleCatalog/>` (replace the `ComingSoon`).
- Modify: `frontend/apps/shell/src/platform/routes.test.tsx` — swap the stale `ComingSoon` assertion for a `<ModuleCatalog/>` mock, matching the `AuditLog`/`Operators` mock pattern.

**Interfaces:**
- Produces: `useModuleCatalog`, `useSyncModules`, `useUpgradeModules`, `moduleVersion` (consumed by Task 2).
- Consumes: `@easybiz/ui` DataGrid/StatusChip/SidePanel/PageHeader/Button; the generated module hooks.

- [ ] **Step 1: Write failing tests** — StatusChip renders "Up to date"/"Upgrade pending"/"Available"/"Missing code" for the 4 states. `moduleVersion(null)`/`('')`/`(undefined)`→"—"; `moduleVersion('1.4.0')`→"1.4.0". `ModuleCatalog` renders PageHeader "Module catalog" with a count badge = number of `upgrade_pending` rows (and no/zero badge when none); a DataGrid row per module with MODULE (name + id mono), CODE VERSION, CATALOG VERSION (both via `moduleVersion`), STATE chip, TENANTS (enabled count); a **Sync catalog** button that calls `SyncModules` and invalidates the catalog; `searchPlaceholder` narrows by name/id; a row with `state:'missing_code'` and null `code_version` renders without crashing (chip + "—"); empty catalog → EmptyState; a failed sync → error toast. Row click opens a detail SidePanel showing the module's permissions + requires/optional + publishes/subscribes + tenant counts (rendered from row data).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** StatusChip extension, `modules.ts`, the screen (DataGrid columns in `useMemo`, header badge from the `upgrade_pending` count, Sync button + invalidation + error toast, row-click detail SidePanel), route swap.
- [ ] **Step 4: Run → PASS** (+ full frontend suite green).
- [ ] **Step 5: Commit** "Add platform Module catalog screen (list, state chips, Sync, detail)".

---

### Task 2: Guarded cross-tenant "Upgrade all tenants" action

**Files:**
- Modify: `frontend/apps/shell/src/platform/ModuleCatalog.tsx` — add an **Upgrade all tenants** button in the toolbar opening a typed-confirm `SidePanel` (reuse the `TenantDetail.tsx` delete pattern): an `Alert variant="warn" title="This can't be undone"` explaining it migrates **all** tenant schemas; a `Field label="Type UPGRADE to confirm"` + `Input`; `DialogFooter primaryLabel="Upgrade all tenants" primaryVariant="danger" primaryDisabled={typed !== 'UPGRADE'} primaryLoading={upgrade.isPending}`. `onConfirm` passed ONLY when `typed === 'UPGRADE'`; the handler `confirmUpgrade()` has a HARD internal gate (`if (typed !== 'UPGRADE') return`) before `upgrade.mutateAsync()`. On success: close panel, invalidate catalog, success toast ("All tenants upgraded"); on error: error toast, panel stays open, button un-loads.
- Modify: `frontend/apps/shell/src/platform/ModuleCatalog.test.tsx` — add the upgrade tests.

**Interfaces:**
- Consumes: `useUpgradeModules` (Task 1), the typed-confirm pattern from `TenantDetail.tsx`.

- [ ] **Step 1: Write failing tests** — the **Upgrade all tenants** button opens the panel; the primary is disabled until the user types exactly `UPGRADE`; **clicking the (disabled) primary with a non-matching value does NOT call `UpgradeModules`**; **Ctrl/Cmd+Enter with a non-matching value does NOT call `UpgradeModules`** (the A2 bypass regression); typing `UPGRADE` then confirming calls `UpgradeModules` once, closes the panel, invalidates the catalog, and shows a success toast; a failed upgrade shows an error toast and leaves the panel open with the button no longer loading.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the guarded upgrade-all flow (guarded `onConfirm` + hard internal gate, exactly like `confirmDelete`).
- [ ] **Step 4: Run → PASS** (+ full frontend suite green).
- [ ] **Step 5: Commit** "Module catalog: guarded upgrade-all-tenants action".

---

## Notes for the executor
- Frontend-only; all backend exists. The list already returns the full `ModuleCatalogOut`, so the detail panel needs no second fetch (`GetModule` unused).
- **Selective per-tenant upgrade is explicitly DEFERRED** (recorded in the spec) — do NOT build the design's per-version checklist SidePanel; only upgrade-all is backed.
- The upgrade-all guard is the one risky surface — mirror `TenantDetail.tsx`'s typed-delete (guarded `onConfirm` + hard internal early-return) so Ctrl/Cmd+Enter can't bypass it. This is the A2 bug; it has a named regression test.
- This completes the platform operator console (A0–A6).

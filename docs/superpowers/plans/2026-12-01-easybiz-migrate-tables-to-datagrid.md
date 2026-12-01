# Migrate tenant-app tables to DataGrid — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Move every tenant-app table off the hand-rolled `DataTable` onto the new `DataGrid` (sorting + virtualization), then delete `DataTable`.

**Architecture:** Behavior-preserving swap per screen: map `DataTableColumn {key, header, render, align, mono, sortable}` → `DataGridColumn {id, header, cell, align, mono, sortable(+sortValue)}`; DataGrid owns sorting internally (drop the caller's `sort`/`onSortChange` state); selection/bulk-actions move into DataGrid's `bulkActions` prop; row-click/loading/empty keep working. Then remove `DataTable` + its showcase.

**Tech Stack:** React 18 + TS strict + @easybiz/ui `DataGrid` (TanStack Table v8 + Virtual v3) + Vitest/RTL.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md`. `DataGrid` is on main (`@easybiz/ui`). Old table: `packages/ui/src/components/DataTable/DataTable.tsx`.

## Global Constraints
- **Behavior-preserving**: each screen must render the same columns/data/actions and pass its existing tests (update tests only where the DataGrid API genuinely changes a query, e.g. a selection toolbar moving into DataGrid). Keep each screen's existing public behavior.
- `DataGridProps.columns` must be **referentially stable** — wrap each screen's columns in `useMemo`.
- DataGrid sorting is internal: a previously-`sortable` column needs a `sortValue(row)`; drop any `sort`/`onSortChange` state the screen threaded for the old table.
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **Selection identity after sort** — Review queue selection must track row id, not position, when the grid is sorted (DataGrid keys by `rowKey`) → Task 2 test: select a row, sort, selection still points to the same entry.
- **Bulk-action toolbar not duplicated** — Review queue's hand-rolled "N selected · Approve selected" toolbar must be replaced by DataGrid's `bulkActions` (one toolbar, not two) → Task 2 test.
- **Row-click vs checkbox/action-cell** — clicking a Review-queue row opens the panel, but clicking its checkbox or Approve/Reject buttons does NOT (DataGrid already guards this) → Task 2 test survives.
- **Empty/loading unchanged** — every migrated screen still shows its EmptyState/skeleton → each task's tests.
- **No remaining `DataTable` import** after Task 3 → Task 3 greps clean + the package no longer exports it.

---

### Task 1: Migrate the four simple tables (Projects, My time, Sessions, Modules)

**Files:**
- Modify: `apps/shell/src/routes/timesheets/Projects.tsx`, `apps/shell/src/routes/timesheets/MyTime.tsx`, `apps/shell/src/routes/admin/Sessions.tsx`, `apps/shell/src/routes/admin/Modules.tsx`
- Modify their tests if a query changes: `Projects.test.tsx`, `MyTime.test.tsx`, `Sessions.test.tsx`, `Modules.test.tsx`

These four use `DataTable` with columns only (no selection). Batch them — same-shape change.

**Interfaces:**
- Consumes: `DataGrid`, `DataGridColumn` from `@easybiz/ui`.

- [ ] **Step 1: For each screen**, replace `DataTable`/`DataTableColumn` with `DataGrid`/`DataGridColumn`: `key→id`, `render→cell`, keep `align`/`mono`; wrap `columns` in `useMemo`. For any column that was `sortable`, add `sortValue(row)`; drop the screen's `sort`/`onSortChange` state if present (DataGrid sorts internally). Keep `rowKey`, `onRowClick`, `loading`, `emptyLabel`. Preserve each screen's existing filter/search/other UI unchanged.
- [ ] **Step 2: Run each screen's tests** — update only assertions that break due to a real DataGrid DOM difference (e.g. a sortable header is now a button); the data/columns/actions assertions should still pass. `bun run --filter @easybiz/shell test -- Projects MyTime Sessions Modules`.
- [ ] **Step 3:** make them green.
- [ ] **Step 4: Gate** + commit "Migrate Projects/MyTime/Sessions/Modules tables to DataGrid".

---

### Task 2: Migrate Review queue (selection + bulk-action toolbar + panel)

**Files:**
- Modify: `apps/shell/src/routes/timesheets/ReviewQueue.tsx`
- Modify: `apps/shell/src/routes/timesheets/ReviewQueue.test.tsx`

**Interfaces:**
- Consumes: `DataGrid` (`selectable`, `selectedKeys`, `onSelectionChange`, `bulkActions`, `onRowClick`).

- [ ] **Step 1: Write/adjust the failing tests** to the new structure: selecting rows shows ONE toolbar (DataGrid's) with the selected count + the existing "Clear" + "Approve selected" actions passed via `bulkActions`; selecting a row then sorting keeps the SAME entry selected (id-keyed); row click opens the `EntryPanel` but a click on the checkbox or the Approve/Reject buttons does not; the policy-gated approve (own-entry disabled, over-limit reactive) is unchanged; empty → "Nothing is waiting for your review".
- [ ] **Step 2: Run → FAIL** (DataGrid not yet wired).
- [ ] **Step 3: Implement.** Replace the `DataTable` with `DataGrid`; move the screen's hand-rolled selection toolbar (the "N selected · {hours} · Clear · Approve selected" bar) into DataGrid's `bulkActions` prop (DataGrid renders "N selected · {bulkActions}"; pass the hours summary + Clear + Approve-selected button as the node). Map columns `key→id`/`render→cell`; keep the Decision column's per-row Approve/Reject + the policy gating exactly as-is. Keep `onRowClick`→`openPanel`, `selectedKeys`/`onSelectionChange`, `emptyLabel`. Add `sortValue` for any columns worth sorting (employee, date, hours) — optional but nice; at minimum preserve behavior.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Gate** + commit "Migrate Review queue to DataGrid".

---

### Task 3: Retire the old DataTable

**Files:**
- Delete: `packages/ui/src/components/DataTable/DataTable.tsx`, `packages/ui/src/components/DataTable/DataTable.test.tsx`, `apps/shell/src/routes/sections/DataTableSection.tsx`
- Modify: `packages/ui/src/index.ts` (remove `DataTable`/`DataTableColumn`/`DataTableSort` exports), `apps/shell/src/routes/sections/componentSections.ts` + `apps/shell/src/routes/DesignSystem.tsx` (remove the `DataTableSection` entry/import — `DataGridSection` remains).

- [ ] **Step 1: Verify no consumers remain** — `grep -rn "DataTable" frontend/apps frontend/packages | grep -v DataGrid | grep -v node_modules` returns nothing but the files being deleted.
- [ ] **Step 2: Delete** the DataTable component + test + section; remove the exports + the showcase entry.
- [ ] **Step 3: Gate** (typecheck catches any dangling import) + confirm the grep is clean.
- [ ] **Step 4: Commit** "Remove the old DataTable (migrated to DataGrid)".

---

## Notes for the executor
- Read each screen + its test before changing it; preserve the screen's existing behavior and as many test assertions as possible — this is a swap, not a redesign.
- `DataGrid` virtualizes and sorts internally; don't re-implement those in the screens.
- The platform Tenants list already uses `DataGrid` (done in the DataGrid PR) — don't touch it.

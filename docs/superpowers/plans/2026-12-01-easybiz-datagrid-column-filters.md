# DataGrid per-column filters — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add per-column filtering to `DataGrid` (TanStack `columnFilters`) — a text/select filter control per filterable column via a header popover — keep the global search bar, and replace the Tenants status tabs with a Status column-filter, then roll out column filters to the other tables.

**Architecture:** Each `DataGridColumn` opts in with `filter: 'text' | 'select'`. DataGrid enables TanStack `getFilteredRowModel` column filtering alongside the existing global filter (they compose). A filterable column's header shows a funnel button → a Radix Popover holding the control (`Input` for text, `Select` for enum, options from `getFacetedUniqueValues`); an active filter highlights the funnel. Global search (toolbar) is unchanged.

**Tech Stack:** React 18 + TS strict + @tanstack/react-table@^8 (`columnFilters`, `getFilteredRowModel`, `getFacetedUniqueValues`) + `@radix-ui/react-popover@^1` + existing `@easybiz/ui` `Input`/`Select`.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md`. The captured design uses status TABS + global search; per-column filtering is a deliberate improvement (owner-approved) — tabs are removed in favor of a Status column-filter.

## Global Constraints
- `@radix-ui/react-popover@^1` added to `packages/ui` (committed).
- Column filtering COMPOSES with the global search (toolbar) and the active-tab narrowing is removed from Tenants (replaced by the Status column-filter).
- Dense design: the header filter control is a compact funnel icon; active = accent highlight + a reset.
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **Column filter + global search compose** — a global search term AND a column filter both apply (AND) → Task 1 test.
- **Select options are the actual values present** — a 'select' column's dropdown lists the distinct `filterValue`s in the data (faceted), plus an "All"/clear → Task 1 test.
- **Active filter is visible + clearable** — the funnel shows an active state and the popover has a clear/reset → Task 1 test.
- **Virtualization + filtering** — filtering a 5k set still virtualizes and the filtered count is correct (filter runs on the full model) → Task 1 test.
- **Tenants: no tabs regression** — removing the tabs doesn't break the count display or the filtering; Status column-filter yields the same active/suspended subsets the tabs did → Task 2 test.

---

### Task 1: DataGrid per-column filtering + Popover

**Files:**
- Create: `packages/ui/src/components/Popover/Popover.tsx` (thin Radix Popover wrapper: trigger + content, design-styled) + `Popover.test.tsx`.
- Modify: `packages/ui/src/components/DataGrid/DataGrid.tsx` + `DataGrid.test.tsx`.
- Modify: `packages/ui/src/index.ts` (export `Popover`).
- Modify: `apps/shell/src/routes/sections/DataGridSection.tsx` (showcase a filterable column).

**Interfaces:**
- Produces on `DataGridColumn<T>`: `filter?: 'text' | 'select'` (opt-in per-column filter; reuses the existing `filterValue(row): string` for both the match + the select options). `Popover` component.
- Consumes: TanStack `columnFilters` state, `getFilteredRowModel`, per-column `filterFn` (`includesString` for text, `equals` for select), `getFacetedUniqueValues`; `@easybiz/ui` `Input`/`Select`.

- [ ] **Step 1: Write failing tests** (`Popover.test.tsx`: opens on trigger click, closes on Escape/outside, renders content). `DataGrid.test.tsx`: a `filter:'text'` column shows a funnel header button → popover with a text input that narrows rows; a `filter:'select'` column's popover lists the distinct values (faceted) + an "All"/clear and selecting one narrows to equal matches; the funnel shows an active state when a filter is set and clears via a reset; a column filter AND the global search both apply; filtering a large (5k) virtualized set yields the correct filtered rows.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.** `Popover` wraps Radix. In `DataGrid`: enable `getFilteredRowModel` for column filters (keep the global filter), set per-column `filterFn` by `filter` type, `getFacetedUniqueValues` for select options (derived from `filterValue`). Header for a filterable column renders the label + sort affordance + a **funnel button** → `Popover` containing `Input` (text) or `Select` (enum, options = faceted values + an "All" that clears). Manage `columnFilters` state internally. Active filter → accent funnel + a reset in the popover.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Showcase + commit** "Add DataGrid per-column filtering (header popover)".

---

### Task 2: Tenants — replace tabs with a Status column-filter

**Files:**
- Modify: `apps/shell/src/platform/TenantsList.tsx` + `TenantsList.test.tsx`

- [ ] **Step 1: Adjust tests** — the All/Active/Suspended TABS are GONE; instead the Status column has a select filter (All/Active/Suspended) that narrows rows; the global search still works; the count in the PageHeader (total) remains. Remove the tab-count assertions; add a Status-column-filter test (select "Suspended" → only inactive rows).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.** Remove the `Tabs`/`TabsList`/`TabsTrigger` + the `tab` state + the tab-based row narrowing + the `filters={<Tabs/>}` toolbar slot. Make the Status column `filter:'select'` (its `filterValue` returns 'Active'/'Suspended'); make name/slug/domain columns `filter:'text'` (optional, nice). Keep `searchPlaceholder` (global search) + `actions` (Create tenant). PageHeader keeps title + total count.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Tenants: replace status tabs with a Status column-filter".

---

### Task 3: Roll out column filters to the other tables

**Files:**
- Modify: `apps/shell/src/routes/timesheets/ReviewQueue.tsx`, `Projects.tsx`, `MyTime.tsx`, `admin/Sessions.tsx`, `admin/Modules.tsx` (+ their tests where a filter adds an assertion)

- [ ] **Step 1:** Add sensible per-column filters (keep the global search on each): Review queue — Status not shown (all submitted) but Project/Employee as `text`; Projects — Status as `select` (Active/Inactive); My time — Status as `select`; Modules — Status as `select` (Enabled/Available/Disabled); Sessions — Device as `text`. Add `filter` to those columns; the `filterValue`s already exist (added in #40) or add them. Don't disturb actions/selection/behavior.
- [ ] **Step 2:** Update each screen's test with one assertion that a column filter narrows rows; keep existing assertions.
- [ ] **Step 3: Gate** + commit "Add per-column filters to the tenant-app tables".

---

## Notes for the executor
- Column filtering is ADDITIVE to the global search (both apply, AND).
- Tenants LOSES its tabs (owner-approved); every other screen keeps its global search + gains column filters.
- The funnel popover must be keyboard-accessible (Radix handles focus/Escape) and the active state discoverable.

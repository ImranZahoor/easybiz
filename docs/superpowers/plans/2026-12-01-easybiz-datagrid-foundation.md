# DataGrid foundation + Tenants rebuild — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build one high-performance, design-correct data table — `DataGrid` (sorting + global filter + row selection with a bulk-action toolbar + row virtualization) — in `@easybiz/ui`, then rebuild the platform Tenants list on it (design-correct).

**Architecture:** Headless **TanStack Table v8** (`@tanstack/react-table`) for the data engine (columns, sorting, filtering, selection) + **TanStack Virtual v3** (`@tanstack/react-virtual`) for row virtualization, styled to the design system. Built as a NEW component `DataGrid` that coexists with the current hand-rolled `DataTable`; the tenant-app tables migrate to it in follow-up PRs, then `DataTable` is removed. Client-side sort/filter now (backend returns full lists); the API is shaped so a later server-driven mode (manual sorting/pagination) drops in without a rewrite.

**Tech Stack:** React 18 + TS strict + @tanstack/react-table@^8 + @tanstack/react-virtual@^3 + Tailwind v4 (design tokens) + Vitest/RTL.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md`. Design anatomy: `frontend/design-notes/components.md` (DataTable/FilterBar/StatusChip/Pagination) + `platform-admin.md` screen 1 (the Tenants layout: PageHeader + tabs row with a right-aligned filter input + table).

## Global Constraints
- Dense design: row min-height ~32px (`--size-row-min`), header row = uppercase `label` style, mono cells where the design shows mono, right-aligned numeric columns, selected row = `accent-wash`, hover = `surface-subtle`.
- Selection toolbar = the design's ink/dark bar ("N selected · <actions>"), same as the current timesheets Review-queue toolbar.
- Deps already installed in `packages/ui` (`@tanstack/react-table@^8`, `@tanstack/react-virtual@^3`).
- Do NOT modify or break the existing `DataTable` (tenant-app tables still use it). `DataGrid` is additive.
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **Large dataset performance** — 10k rows must virtualize (only ~visible rows in the DOM), not render 10k nodes → Task 2 test asserts the rendered row count is far smaller than the data length for a large dataset.
- **Sort stability + types** — sorting a numeric column sorts numerically (not lexically), and a column with no `sortable` is not clickable → Task 1 tests.
- **Filter + selection interaction** — filtering then selecting selects only the filtered-visible rows the user sees; clearing the filter doesn't silently carry hidden selections into a bulk action in a surprising way → Task 1 test (selection reflects what's visible/intended).
- **Empty filtered result** — a filter matching nothing shows the EmptyState, not a blank body or a broken virtualizer → Task 1/2 test.
- **Keyboard/a11y on row-click** — a clickable row is keyboard-operable (the current `DataTable` learned this the hard way) → Task 1 test (role/tabindex/Enter).

---

### Task 1: `DataGrid` core (columns, sorting, filter, selection + toolbar)

**Files:**
- Create: `frontend/packages/ui/src/components/DataGrid/DataGrid.tsx`
- Create: `frontend/packages/ui/src/components/DataGrid/DataGrid.test.tsx`
- Modify: `frontend/packages/ui/src/index.ts` — export `DataGrid` + its types.
- Modify: `frontend/apps/shell/src/routes/sections/` + `componentSections.ts` — add a `DataGridSection` showcase (mirror the existing `DataTableSection`).

**Interfaces:**
- Produces:
```ts
export interface DataGridColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  mono?: boolean
  sortable?: boolean
  sortValue?: (row: T) => string | number   // required when sortable, drives comparison
  filterValue?: (row: T) => string           // contributes to the global filter match
  width?: number | string
}
export interface DataGridProps<T> {
  columns: DataGridColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  loading?: boolean
  emptyLabel?: string
  onRowClick?: (row: T) => void
  globalFilter?: string                      // controlled search string (screen owns the input)
  selectable?: boolean
  selectedKeys?: Set<string>
  onSelectionChange?: (rows: T[]) => void
  bulkActions?: ReactNode                     // rendered in the toolbar while rows are selected
  initialSort?: { id: string; desc: boolean }
  className?: string
}
```
- Consumes: TanStack Table (`useReactTable`, `getCoreRowModel`, `getSortedRowModel`, `getFilteredRowModel`, `flexRender`, `ColumnDef`, `SortingState`, `RowSelectionState`), `@easybiz/ui` `EmptyState`, `Kbd`? (no), `StatusChip` (consumers supply via `cell`).

- [ ] **Step 1: Write failing tests** (`DataGrid.test.tsx`): renders a header per column + a row per item; clicking a `sortable` header toggles asc→desc and reorders rows by `sortValue` (numeric column sorts numerically); a non-sortable header is not a button / doesn't reorder; `globalFilter="x"` shows only rows whose any `filterValue` contains "x" (case-insensitive); with `selectable`, checking rows calls `onSelectionChange` with those rows and renders the `bulkActions` toolbar showing the selected count; `onRowClick` fires on row click AND on Enter/Space when focused (role="button"/tabIndex), but NOT when the selection checkbox cell is clicked; empty `rows` or empty filtered result → `emptyLabel` EmptyState; `loading` → skeleton rows.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `DataGrid`.** Map `DataGridColumn` → TanStack `ColumnDef` (sorting via `sortingFn` using `sortValue`; a global `filterFn` matching across `filterValue`s). Manage `sorting`/`rowSelection`/`globalFilter` state (sorting + selection internal, `globalFilter` controlled from the prop). A leading checkbox column when `selectable`. Header cells: uppercase label; sortable ones are buttons with an asc/desc indicator. Body rows: dense, `onRowClick` with keyboard support (role="button", tabIndex=0, Enter/Space), checkbox cell stops propagation. The ink **bulk-action toolbar** renders above the table when `selectedKeys.size > 0` (count + `bulkActions`). Empty/loading states. (Row virtualization is Task 2 — render all rows for now.)
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Showcase** — add `DataGridSection` with a sortable/filterable/selectable example. Commit "Add DataGrid core (TanStack Table: sort, filter, selection)".

---

### Task 2: Row virtualization

**Files:**
- Modify: `frontend/packages/ui/src/components/DataGrid/DataGrid.tsx`
- Modify: `frontend/packages/ui/src/components/DataGrid/DataGrid.test.tsx`

**Interfaces:**
- Consumes: `@tanstack/react-virtual` `useVirtualizer`.

- [ ] **Step 1: Write failing test** — render `DataGrid` with 5,000 rows inside a fixed-height scroll container; assert the number of rendered row elements is small (e.g. < 100), not 5,000 (proves virtualization); the sticky header is present; sorting/filter still work over the full dataset (sort a 5k set, the first virtual row reflects the sorted order).
- [ ] **Step 2: Run → FAIL** (all 5k rows render).
- [ ] **Step 3: Implement.** Wrap the table body in a scroll container with `useVirtualizer` (estimate row height from `--size-row-min`, overscan ~8); render only virtual rows with a top/bottom spacer (or translateY). Keep the header sticky outside the virtualized body. Ensure selection/sort/filter operate on the full row model, not just visible rows.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Virtualize DataGrid rows (TanStack Virtual)".

---

### Task 3: Rebuild the platform Tenants list on `DataGrid` (design-correct)

**Files:**
- Create: `frontend/apps/shell/src/platform/tenants.ts` (if not present — the closed #38 had it; re-create the helpers: `useTenants`, `useTenantOverview`, `primaryDomain`, `tenantIsActive`, `formatPlatformDate`; drop `filterTenants` — the grid's globalFilter replaces it).
- Create: `frontend/apps/shell/src/platform/TenantsList.tsx`
- Modify: `frontend/apps/shell/src/platform/routes.tsx` — `/tenants` → `TenantsList`; `/tenants/:slug` + `/tenants/new` → `ComingSoon`.
- Create: `frontend/apps/shell/src/platform/tenants.test.ts`, `TenantsList.test.tsx`
- Modify: `frontend/packages/ui/src/components/StatusChip/StatusChip.tsx` (+test) — add `active`/`suspended`/`provisioning` statuses (Active = ink fill, Suspended = warn, Provisioning = accent) — the tenant status chips the closed #38 needed.

**Interfaces:**
- Consumes: `DataGrid` (Task 1/2), `useTenants`/`useTenantOverview`/helpers, `@easybiz/ui` (PageHeader, Tabs, Input, StatusChip, Button, EmptyState), `useNavigate`.

- [ ] **Step 1: Write failing tests** (`tenants.test.ts` for the helpers per the old #38 coverage; `TenantsList.test.tsx`): the layout matches the design — PageHeader "Tenants" + "Create tenant"; a tabs row (All/Active/Suspended, counts from `/overview`) with the **filter input right-aligned ON the tabs row** (not a full-width bar); the DataGrid shows TENANT (name+slug) · PRIMARY DOMAIN · MODULES · STATUS (chip reads **Active/Suspended**, never "Approved"/"Rejected") · CREATED, sortable by name/created; typing in the filter narrows rows (via DataGrid `globalFilter`) and combines with the active tab; Suspended tab shows only inactive; row click → `/tenants/<slug>`; Create → `/tenants/new`; empty → EmptyState.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.** `StatusChip`: add the 3 statuses. `TenantsList`: PageHeader; a header row with `Tabs` (left) + a small right-aligned filter `Input` "Filter by name, slug, domain" (local state → `DataGrid globalFilter`); tab state narrows the rows passed to DataGrid (All/`is_active`/`!is_active`); `DataGrid` columns per the design (status via the new `StatusChip status={active?'active':'suspended'}`, created via `formatPlatformDate`, sortable name/created, `onRowClick`→detail). Wire routes.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Rebuild Tenants list on DataGrid (design-correct)".

---

## Notes for the executor
- `DataGrid` is additive — the old `DataTable` stays for now. Follow-up PRs migrate the tenant-app tables (Review queue, Projects, My time, Modules, Sessions) to `DataGrid`, then delete `DataTable`.
- Client-side only in this plan (sort/filter/virtualize in the browser). The `DataGridProps` surface should not preclude a later `manualSorting`/server-paging mode — but do NOT build server mode now.
- The design's right-aligned filter on the tabs row is the fix for the reported mismatch — the filter is a compact input beside the tabs, not a full-width row.

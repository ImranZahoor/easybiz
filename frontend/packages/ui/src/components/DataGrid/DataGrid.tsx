import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type FilterFn,
  type PaginationState,
  type Row,
  type RowData,
  type RowSelectionState,
  type SortingFn,
  type SortingState,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from '../../cn'
import { useIsMobile } from '../../useBreakpoint'
import { Button } from '../Button/Button'
import { Checkbox } from '../Checkbox/Checkbox'
import { EmptyState } from '../EmptyState/EmptyState'
import { Input } from '../Input/Input'
import { Popover } from '../Popover/Popover'
import { Select, type SelectOption } from '../Select/Select'
import { Skeleton } from '../Skeleton/Skeleton'

declare module '@tanstack/react-table' {
  // Per-column rendering hints carried through to the <th>/<td>.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: 'left' | 'right'
    mono?: boolean
    width?: number | string
  }
}

export interface DataGridColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  mono?: boolean
  sortable?: boolean
  /** Required when `sortable`; drives the sort comparison (numbers sort numerically). */
  sortValue?: (row: T) => string | number
  /** Contributes this column's text to the global filter match; also powers per-column filtering. */
  filterValue?: (row: T) => string
  /** Opt-in per-column filter rendered as a header funnel → popover. `text`/`select` filter the
   * loaded rows client-side (via `filterValue`); `dateRange` is controlled by the screen (`range`
   * + `onRangeChange`) so it can drive a server-side query. */
  filter?: 'text' | 'select' | 'dateRange'
  /** `select` filter: fix the dropdown's choices to this full set (with readable labels) instead of
   * deriving them from the loaded rows — use for enum/reference columns so every valid value is
   * offerable even when the current data doesn't contain it. Values must match `filterValue`. */
  filterOptions?: { value: string; label: string }[]
  /** `dateRange` filter: the current {start,end} ISO range the screen owns. */
  range?: { start: string; end: string }
  /** `dateRange` filter: called with the chosen ISO start/end. */
  onRangeChange?: (start: string, end: string) => void
  width?: number | string
}

export interface DataGridProps<T> {
  /** Keep this referentially stable (e.g. `useMemo`) — a new identity rebuilds the table's column model. */
  columns: DataGridColumn<T>[]
  /**
   * Keep referentially stable (react-query `data ?? []` or a `useMemo`) — a new `rows` identity
   * resets client pagination to page 1, so an inline `rows={items.filter(...)}` with >`pageSize`
   * rows would be stuck on page 1 across renders.
   */
  rows: T[]
  rowKey: (row: T) => string
  loading?: boolean
  emptyLabel?: string
  onRowClick?: (row: T) => void
  /**
   * The row (by `rowKey`) to paint as the active row — accent-wash fill, the design's
   * `aria-selected` treatment — e.g. the row whose detail panel is open. Controlled; omit it
   * and the grid tracks the last-clicked row itself, so a row-click screen highlights for free.
   */
  activeRowKey?: string
  /** Mobile (`<md`) card body override. Omit to auto-build a card from `columns` (first column as title, rest as label/value rows). */
  renderCard?: (row: T) => ReactNode
  /** Controlled search string — the screen owns the input. Overrides the internal toolbar search. */
  globalFilter?: string
  /** Pair with `globalFilter` to receive edits from the toolbar search input. */
  onGlobalFilterChange?: (value: string) => void
  /** When set, DataGrid renders a compact toolbar search input and owns the filter state itself. */
  searchPlaceholder?: string
  /** Left toolbar slot — tabs / status filters. */
  filters?: ReactNode
  /** Right toolbar slot — primary table actions. */
  actions?: ReactNode
  selectable?: boolean
  /** When provided, a row is selectable only if this returns true — its checkbox is disabled otherwise and it's excluded from select-all. */
  isRowSelectable?: (row: T) => boolean
  selectedKeys?: Set<string>
  onSelectionChange?: (rows: T[]) => void
  /** Rendered in the selection toolbar while rows are selected. */
  bulkActions?: ReactNode
  initialSort?: { id: string; desc: boolean }
  className?: string
  /** Page the rows with a Prev/Next footer instead of virtualized infinite scroll. Default `true`. */
  paginated?: boolean
  /** Client-mode page size. Ignored in server/controlled mode. Default `10`. */
  pageSize?: number
  /** Server/controlled mode: total page count — REQUIRED in server mode (omitting it hides the pager). */
  pageCount?: number
  /** Server/controlled mode: current page, 0-indexed. */
  page?: number
  /**
   * Presence of this prop switches DataGrid into manual (server) pagination: `rows` is rendered
   * as-is — the server's current page, never client-sliced — and Prev/Next call this with the
   * next 0-indexed page. Sorting/global-filter still run, but only over the given page. Selection
   * is page-scoped in this mode (the client never holds other pages), so cross-page select-all
   * does not apply; use client mode where cross-page bulk selection matters.
   */
  onPageChange?: (page: number) => void
  /** Server/controlled mode: total row count across all pages, surfaced in the pager summary. */
  totalRows?: number
}

const SELECT_COLUMN_ID = '__select__'
const SKELETON_ROW_COUNT = 4
/** Initial virtualizer row-height estimate; keep in sync with theme.css `--size-row-min`. */
const ROW_HEIGHT = 32

/**
 * Dense TanStack-backed data table: numeric-aware sorting, a case-insensitive global filter
 * across columns, row selection with an ink bulk-action toolbar, clickable + keyboard-operable
 * rows, and empty/loading states. Paginated (default): a Prev/Next footer pages the rows,
 * client-side by default or server-side when `onPageChange` is passed. With `paginated={false}`
 * the body is row-virtualized (TanStack Virtual) instead, so only the visible window plus
 * overscan is in the DOM. Sort/filter/selection operate on the full set in every mode except
 * server pagination, where they're scoped to the given page. Below `md`, rows render as a
 * stacked card list instead of the table (see `renderCard`); the table path is untouched at `md`+.
 */
export function DataGrid<T>({
  columns,
  rows,
  rowKey,
  activeRowKey,
  loading = false,
  emptyLabel = 'No records',
  onRowClick,
  renderCard,
  globalFilter,
  onGlobalFilterChange,
  searchPlaceholder,
  filters,
  actions,
  selectable = false,
  isRowSelectable,
  selectedKeys,
  onSelectionChange,
  bulkActions,
  initialSort,
  className,
  paginated = true,
  pageSize = 10,
  pageCount,
  page,
  onPageChange,
  totalRows,
}: DataGridProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(() =>
    initialSort ? [{ id: initialSort.id, desc: initialSort.desc }] : [],
  )
  const [internalSelection, setInternalSelection] = useState<RowSelectionState>({})
  const [internalFilter, setInternalFilter] = useState('')
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  // Uncontrolled active row (the last-clicked). A screen can take control via `activeRowKey`
  // (e.g. clear it when the detail panel closes); otherwise the grid highlights on its own.
  const [internalActiveKey, setInternalActiveKey] = useState<string | undefined>(undefined)
  const resolvedActiveKey = activeRowKey ?? internalActiveKey

  function activateRow(row: T) {
    setInternalActiveKey(rowKey(row))
    onRowClick?.(row)
  }
  const [pageIndex, setPageIndex] = useState(0)
  const isMobile = useIsMobile()

  // Manual (server) mode kicks in once a page-change callback is supplied; otherwise, when
  // paginated, DataGrid pages the rows itself.
  const manualPagination = paginated && onPageChange !== undefined
  const clientPagination = paginated && !manualPagination
  const paginationState = useMemo<PaginationState>(() => ({ pageIndex, pageSize }), [pageIndex, pageSize])

  // Controlled `globalFilter` wins; otherwise DataGrid owns the filter for its toolbar search.
  const resolvedFilter = globalFilter ?? internalFilter
  function handleFilterChange(value: string) {
    if (onGlobalFilterChange) onGlobalFilterChange(value)
    else setInternalFilter(value)
  }

  // A new search/filter narrows (or widens) the result set — always land back on page 1.
  useEffect(() => {
    setPageIndex(0)
  }, [resolvedFilter])

  const isControlledSelection = selectedKeys !== undefined
  const rowSelection = useMemo<RowSelectionState>(() => {
    if (!isControlledSelection) return internalSelection
    const next: RowSelectionState = {}
    for (const key of selectedKeys) next[key] = true
    return next
  }, [isControlledSelection, selectedKeys, internalSelection])

  const globalFilterFn = useMemo<FilterFn<T>>(
    () => (row, _columnId, value) => {
      const needle = String(value).toLowerCase()
      if (!needle) return true
      return columns.some(
        (column) => column.filterValue?.(row.original).toLowerCase().includes(needle) ?? false,
      )
    },
    [columns],
  )

  const columnDefs = useMemo<ColumnDef<T>[]>(() => {
    const defs: ColumnDef<T>[] = []

    if (selectable) {
      defs.push({
        id: SELECT_COLUMN_ID,
        enableSorting: false,
        enableGlobalFilter: false,
        header: ({ table }) => {
          // Select-all toggles only the filtered-visible AND selectable rows, never filter-hidden
          // or non-selectable ones.
          const filtered = table.getFilteredRowModel().rows.filter((row) => row.getCanSelect())
          const selectedCount = filtered.filter((row) => row.getIsSelected()).length
          const allSelected = filtered.length > 0 && selectedCount === filtered.length
          return (
            <Checkbox
              aria-label="Select all rows"
              checked={allSelected ? true : selectedCount > 0 ? 'indeterminate' : false}
              onCheckedChange={(checked) => {
                table.setRowSelection((prev) => {
                  const next = { ...prev }
                  for (const row of filtered) {
                    if (checked === true) next[row.id] = true
                    else delete next[row.id]
                  }
                  return next
                })
              }}
            />
          )
        },
        cell: ({ row }) => (
          <Checkbox
            aria-label="Select row"
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onCheckedChange={(checked) => row.toggleSelected(checked === true)}
          />
        ),
      })
    }

    for (const column of columns) {
      const sortingFn: SortingFn<T> = (a, b) => {
        const av = column.sortValue?.(a.original) ?? ''
        const bv = column.sortValue?.(b.original) ?? ''
        if (typeof av === 'number' && typeof bv === 'number') return av - bv
        return String(av).localeCompare(String(bv))
      }
      defs.push({
        id: column.id,
        accessorFn: (row) => column.filterValue?.(row) ?? '',
        enableSorting: column.sortable ?? false,
        sortDescFirst: false,
        sortingFn,
        enableColumnFilter: column.filter === 'text' || column.filter === 'select',
        filterFn: column.filter === 'select' ? 'equals' : 'includesString',
        meta: { align: column.align, mono: column.mono, width: column.width },
        header: ({ column: tsColumn }) => (
          <div
            className={cn(
              'inline-flex items-center gap-1',
              column.align === 'right' && 'flex-row-reverse',
            )}
          >
            {column.sortable ? (
              <button
                type="button"
                onClick={tsColumn.getToggleSortingHandler()}
                className={cn(
                  'inline-flex items-center gap-1 text-label font-bold uppercase text-muted hover:text-ink',
                  column.align === 'right' && 'flex-row-reverse',
                )}
              >
                <span>{column.header}</span>
                {/* Active ink arrow when sorted; otherwise a dim neutral ⇅ so the column reads as
                    sortable. Decorative — the <button> already conveys sortability to AT. */}
                <span aria-hidden="true" className={tsColumn.getIsSorted() ? undefined : 'opacity-40'}>
                  {tsColumn.getIsSorted() === 'asc' ? '▲' : tsColumn.getIsSorted() === 'desc' ? '▼' : '⇅'}
                </span>
              </button>
            ) : (
              <span className="text-label font-bold uppercase text-muted">{column.header}</span>
            )}
            {(column.filter === 'text' || column.filter === 'select') && (
              <ColumnFilterControl kind={column.filter} label={column.header} column={tsColumn}
                fixedOptions={column.filterOptions} />
            )}
            {column.filter === 'dateRange' && column.range && column.onRangeChange && (
              <DateRangeFilterControl label={column.header} range={column.range} onChange={column.onRangeChange} />
            )}
          </div>
        ),
        cell: ({ row }) => column.cell(row.original),
      })
    }

    return defs
  }, [columns, selectable])

  function emitSelection(next: RowSelectionState) {
    const selected = rows.filter((row) => next[rowKey(row)])
    onSelectionChange?.(selected)
  }

  const table = useReactTable<T>({
    data: rows,
    columns: columnDefs,
    state: { sorting, rowSelection, globalFilter: resolvedFilter, columnFilters, pagination: paginationState },
    getRowId: (row) => rowKey(row),
    enableRowSelection: isRowSelectable ? (row) => isRowSelectable(row.original) : selectable,
    enableSortingRemoval: false,
    globalFilterFn,
    manualPagination,
    pageCount: manualPagination ? pageCount ?? -1 : undefined,
    onColumnFiltersChange: setColumnFilters,
    onSortingChange: setSorting,
    onPaginationChange: (updater) => {
      const next = typeof updater === 'function' ? updater(paginationState) : updater
      setPageIndex(next.pageIndex)
    },
    onRowSelectionChange: (updater) => {
      const next = typeof updater === 'function' ? updater(rowSelection) : updater
      if (!isControlledSelection) setInternalSelection(next)
      emitSelection(next)
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    getPaginationRowModel: clientPagination ? getPaginationRowModel() : undefined,
  })

  // Client mode: the current page's rows. Server mode: `rows` as given (no client slicing, since
  // getPaginationRowModel is never added). `paginated={false}`: the full filtered+sorted set.
  const modelRows = table.getRowModel().rows
  const selectedCount = Object.values(rowSelection).filter(Boolean).length
  const colSpan = columnDefs.length

  // Select-all toggles only the filtered-visible AND selectable rows, never filter-hidden or
  // non-selectable ones. Shared by the table's header checkbox and the card list's select-all bar.
  function toggleSelectAll(checked: boolean | 'indeterminate') {
    const filtered = table.getFilteredRowModel().rows.filter((row) => row.getCanSelect())
    table.setRowSelection((prev) => {
      const next = { ...prev }
      for (const row of filtered) {
        if (checked === true) next[row.id] = true
        else delete next[row.id]
      }
      return next
    })
  }

  // Virtualize the FILTERED + SORTED row model; sort/filter run over the full dataset upstream.
  // Only active on the `paginated={false}` path — a page's worth of rows is rendered directly.
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowVirtualizer = useVirtualizer({
    count: paginated ? 0 : modelRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  })
  const virtualRows = rowVirtualizer.getVirtualItems()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0]!.start : 0
  const paddingBottom =
    virtualRows.length > 0
      ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1]!.end
      : 0

  const hasToolbar = searchPlaceholder !== undefined || filters !== undefined || actions !== undefined

  // Pager: client mode derives page count from the filtered row model; server mode trusts the
  // caller's `pageCount`. Hidden whenever there's at most one page.
  const currentPageCount = !paginated ? 0 : manualPagination ? pageCount ?? 0 : table.getPageCount()
  const showPager = paginated && !loading && currentPageCount > 1
  const canGoPrev = !paginated ? false : manualPagination ? (page ?? 0) > 0 : table.getCanPreviousPage()
  const canGoNext = !paginated
    ? false
    : manualPagination
      ? (page ?? 0) < currentPageCount - 1
      : table.getCanNextPage()

  function goPrev() {
    if (manualPagination) onPageChange?.((page ?? 0) - 1)
    else table.previousPage()
  }
  function goNext() {
    if (manualPagination) onPageChange?.((page ?? 0) + 1)
    else table.nextPage()
  }

  const pagerSummary = manualPagination
    ? `Page ${(page ?? 0) + 1} of ${currentPageCount}${totalRows !== undefined ? ` · ${totalRows} total` : ''}`
    : (() => {
        // Only reached when the pager shows (currentPageCount > 1 ⇒ total > pageSize), so total ≥ pageSize+1.
        const total = table.getFilteredRowModel().rows.length
        const start = pageIndex * pageSize + 1
        const end = Math.min(start + pageSize - 1, total)
        return `${start}–${end} of ${total}`
      })()

  /** Shared <tr> renderer for both the paginated (direct) and virtualized row paths. */
  function renderRow(row: Row<T>, index: number, measure: boolean) {
    const selected = row.getIsSelected()
    const active = row.id === resolvedActiveKey
    return (
      <tr
        key={row.id}
        data-testid="datagrid-row"
        data-index={index}
        ref={measure ? rowVirtualizer.measureElement : undefined}
        data-selected={selected || undefined}
        data-active={active || undefined}
        onClick={onRowClick ? () => activateRow(row.original) : undefined}
        // Keyboard operability (WCAG 2.1.1): a clickable row is Tab-reachable and
        // activates on Enter/Space. Keys bubbling up from an inner control (the
        // checkbox) are ignored so only the row itself activates.
        role={onRowClick ? 'button' : undefined}
        tabIndex={onRowClick ? 0 : undefined}
        onKeyDown={
          onRowClick
            ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  if (event.currentTarget !== event.target) return
                  event.preventDefault()
                  activateRow(row.original)
                }
              }
            : undefined
        }
        className={cn(
          'h-[var(--size-row-min)] border-b',
          // The inset ring draws the accent outline on all four sides; the row's own grey border-b
          // sits below it and would show as a grey bottom edge, so an active row's border must be
          // accent — NOT layered over `border-line` (two border-color utilities conflict and the
          // later one in the stylesheet wins), but chosen so only one color class is present.
          active ? 'border-accent ring-1 ring-inset ring-accent' : 'border-line',
          (selected || active) && 'bg-accent-wash',
          onRowClick && 'cursor-pointer hover:bg-surface-subtle',
        )}
      >
        {row.getVisibleCells().map((cell) => {
          const meta = cell.column.columnDef.meta
          const isSelect = cell.column.id === SELECT_COLUMN_ID
          return (
            <td
              key={cell.id}
              // The selection cell must not trigger the row click.
              onClick={isSelect ? (event) => event.stopPropagation() : undefined}
              style={meta?.width !== undefined ? { width: meta.width } : undefined}
              className={cn(
                'px-2 py-1.5 text-body text-ink',
                meta?.mono && 'font-mono text-data-number',
                meta?.align === 'right' && 'text-right',
              )}
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </td>
          )
        })}
      </tr>
    )
  }

  // Mobile select-all state, mirroring the table header checkbox's logic above.
  const filteredSelectableRows = table.getFilteredRowModel().rows.filter((row) => row.getCanSelect())
  const filteredSelectedCount = filteredSelectableRows.filter((row) => row.getIsSelected()).length
  const allFilteredSelected = filteredSelectableRows.length > 0 && filteredSelectedCount === filteredSelectableRows.length

  /** Card renderer for the mobile list — same row model as the table, no virtualization. */
  function renderCardItem(row: Row<T>) {
    const original = row.original
    const selected = row.getIsSelected()
    const active = row.id === resolvedActiveKey
    const clickable = onRowClick !== undefined
    return (
      <div
        key={row.id}
        data-testid="datagrid-card"
        data-selected={selected || undefined}
        data-active={active || undefined}
        className={cn(
          'flex items-start gap-3 rounded-md border p-3',
          active ? 'border-accent ring-1 ring-inset ring-accent' : 'border-line',
          (selected || active) && 'bg-accent-wash',
        )}
      >
        {selectable && (
          <div className="pt-0.5" onClick={(event) => event.stopPropagation()}>
            <Checkbox
              aria-label="Select row"
              checked={selected}
              disabled={!row.getCanSelect()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          </div>
        )}
        <div
          className={cn('flex min-w-0 flex-1 items-center justify-between gap-2', clickable && 'cursor-pointer')}
          onClick={clickable ? () => activateRow(original) : undefined}
          role={clickable ? 'button' : undefined}
          tabIndex={clickable ? 0 : undefined}
          onKeyDown={
            clickable
              ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    if (event.currentTarget !== event.target) return
                    event.preventDefault()
                    activateRow(original)
                  }
                }
              : undefined
          }
        >
          <div className="min-w-0 flex-1">
            {renderCard ? renderCard(original) : <DefaultCard row={original} columns={columns} />}
          </div>
          {clickable && <ChevronIcon />}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('w-full', className)}>
      {/* One bar at a time in the same slot: the ink selection bar while rows are selected,
          otherwise the normal filters/search/actions toolbar. */}
      {selectedCount > 0 ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-md bg-ink px-3 py-2 text-on-ink">
          <p className="text-body font-medium">{selectedCount} selected</p>
          {bulkActions && <div className="flex flex-wrap items-center gap-2">{bulkActions}</div>}
        </div>
      ) : hasToolbar ? (
        <div className="mb-2 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {filters}
            {searchPlaceholder !== undefined && (
              <Input
                type="search"
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={resolvedFilter}
                onChange={(event) => handleFilterChange(event.target.value)}
                className="h-[var(--size-control-sm)] w-full sm:w-56"
              />
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      ) : null}
      {isMobile ? (
        <div className="flex flex-col gap-2">
          {selectable && !loading && modelRows.length > 0 && (
            <div className="flex items-center gap-2 px-1">
              <Checkbox
                aria-label="Select all rows"
                checked={allFilteredSelected ? true : filteredSelectedCount > 0 ? 'indeterminate' : false}
                onCheckedChange={toggleSelectAll}
              />
              <span className="text-small text-muted">Select all</span>
            </div>
          )}
          {loading ? (
            Array.from({ length: SKELETON_ROW_COUNT }).map((_, index) => (
              <div key={`skeleton-${index}`} className="rounded-md border border-line p-3">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="mt-2 h-3 w-full" />
              </div>
            ))
          ) : modelRows.length === 0 ? (
            <EmptyState title={emptyLabel} />
          ) : (
            modelRows.map((row) => renderCardItem(row))
          )}
        </div>
      ) : (
        <div
          ref={scrollRef}
          className={cn(
            'w-full overflow-x-auto rounded-lg border border-line bg-surface',
            !paginated && 'max-h-[32rem] overflow-y-auto',
          )}
        >
          <table className="w-full border-collapse text-body">
            <thead className="sticky top-0 z-10 bg-surface-subtle">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id} className="border-b border-line text-left">
                  {headerGroup.headers.map((header) => {
                    const meta = header.column.columnDef.meta
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        style={meta?.width !== undefined ? { width: meta.width } : undefined}
                        className={cn(
                          'h-[var(--size-row-min)] px-2 align-middle',
                          header.column.id === SELECT_COLUMN_ID && 'w-8',
                          meta?.align === 'right' && 'text-right',
                        )}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: SKELETON_ROW_COUNT }).map((_, index) => (
                  <tr key={`skeleton-${index}`} className="h-[var(--size-row-min)] border-b border-line">
                    <td colSpan={colSpan} className="px-2 py-1.5">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  </tr>
                ))
              ) : modelRows.length === 0 ? (
                <tr>
                  <td colSpan={colSpan} className="p-6">
                    <EmptyState title={emptyLabel} />
                  </td>
                </tr>
              ) : paginated ? (
                modelRows.map((row, index) => renderRow(row, index, false))
              ) : (
                <>
                  {paddingTop > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colSpan} style={{ height: paddingTop }} />
                    </tr>
                  )}
                  {virtualRows.map((virtualRow) => renderRow(modelRows[virtualRow.index]!, virtualRow.index, true))}
                  {paddingBottom > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colSpan} style={{ height: paddingBottom }} />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
      {showPager && (
        <div className="mt-2 flex items-center justify-between gap-3 text-small text-muted">
          <span>{pagerSummary}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={goPrev} disabled={!canGoPrev}>
              Prev
            </Button>
            <Button variant="secondary" size="sm" onClick={goNext} disabled={!canGoNext}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

interface DefaultCardProps<T> {
  row: T
  columns: DataGridColumn<T>[]
}

/** Auto-built mobile card body when no `renderCard` override is given: first column as the
 *  prominent title, the rest as `label: value` rows. */
function DefaultCard<T>({ row, columns }: DefaultCardProps<T>) {
  const [title, ...rest] = columns
  if (!title) return null
  return (
    <div>
      <p className="truncate text-body-strong font-semibold text-ink">{title.cell(row)}</p>
      {rest.length > 0 && (
        <dl className="mt-1 flex flex-col gap-0.5">
          {rest.map((column) => (
            <div key={column.id} className="flex items-baseline justify-between gap-2 text-small">
              <dt className="text-muted">{column.header}</dt>
              <dd
                className={cn(
                  'text-ink',
                  column.mono && 'font-mono text-data-number',
                  column.align === 'right' && 'text-right',
                )}
              >
                {column.cell(row)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Trailing chevron on a clickable mobile card, signaling it opens. */
function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true" className="shrink-0 text-muted">
      <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Empty string can never be a faceted option (empties are filtered out), so it is a
// collision-proof sentinel for the "All"/clear choice in a select column filter.
const SELECT_ALL_VALUE = ''

const DATE_PRESETS: SelectOption[] = [
  { value: 'today', label: 'Today' },
  { value: 'last_7', label: 'Last 7 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_30', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range' },
]

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** {start,end} ISO dates for a preset, in UTC so it matches `toISOString`. Exported for tests. */
export function dateRangeForPreset(preset: string, now: Date = new Date()): { start: string; end: string } {
  const end = isoDate(now)
  if (preset === 'today') return { start: end, end }
  if (preset === 'last_7' || preset === 'last_30') {
    const s = new Date(now)
    s.setUTCDate(s.getUTCDate() - (preset === 'last_7' ? 6 : 29))
    return { start: isoDate(s), end }
  }
  return { start: isoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), end }
}

/** The preset whose range equals {start,end} right now, or 'custom'. Lets the control reflect the
 * applied range on reopen instead of resetting. Exported for tests. */
export function matchDatePreset(range: { start: string; end: string }, now: Date = new Date()): string {
  for (const preset of ['today', 'last_7', 'this_month', 'last_30']) {
    const r = dateRangeForPreset(preset, now)
    if (r.start === range.start && r.end === range.end) return preset
  }
  return 'custom'
}

/** Header funnel → Popover date-range filter: preset ranges plus a custom from/to. Controlled by the
 * screen (drives a server query), so there is no client-side row filtering. The displayed preset and
 * the active (accent) state are derived from the current `range`, so they survive reopen/re-render. */
function DateRangeFilterControl({
  label, range, onChange,
}: {
  label: string
  range: { start: string; end: string }
  onChange: (start: string, end: string) => void
}) {
  const [customChosen, setCustomChosen] = useState(false)
  const matched = matchDatePreset(range)
  const value = customChosen || matched === 'custom' ? 'custom' : matched
  const isActive = matched !== 'this_month'

  function pick(next: string) {
    if (next === 'custom') {
      setCustomChosen(true)
      return
    }
    setCustomChosen(false)
    const r = dateRangeForPreset(next)
    onChange(r.start, r.end)
  }

  return (
    <Popover
      trigger={
        <button
          type="button"
          aria-label={`Filter ${label}`}
          aria-pressed={isActive}
          className={cn(
            'inline-flex h-5 w-5 items-center justify-center rounded-sm hover:bg-surface-subtle focus:outline-none focus:ring-2 focus:ring-accent-line',
            isActive ? 'text-accent-ink' : 'text-muted hover:text-ink',
          )}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
            <path d="M2 3h12l-4.5 5.5V13L6.5 11.5V8.5L2 3Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill={isActive ? 'currentColor' : 'none'} />
          </svg>
        </button>
      }
    >
      <div className="flex w-56 flex-col gap-2">
        <Select aria-label={`${label} range`} options={DATE_PRESETS} value={value} onValueChange={pick} />
        {value === 'custom' && (
          <div className="flex flex-col gap-2">
            <Input type="date" aria-label={`${label} from`} value={range.start} onChange={(e) => onChange(e.target.value, range.end)} className="h-[var(--size-control-sm)]" />
            <Input type="date" aria-label={`${label} to`} value={range.end} onChange={(e) => onChange(range.start, e.target.value)} className="h-[var(--size-control-sm)]" />
          </div>
        )}
        <button
          type="button"
          onClick={() => pick('this_month')}
          disabled={!isActive}
          className="self-start text-small text-muted hover:text-ink disabled:opacity-40"
        >
          Clear filter
        </button>
      </div>
    </Popover>
  )
}

interface ColumnFilterControlProps<T> {
  kind: 'text' | 'select'
  label: string
  column: Column<T, unknown>
  /** Fixed enum/reference choices; when omitted, select options are faceted from the loaded rows. */
  fixedOptions?: { value: string; label: string }[]
}

/** Header funnel → Popover filter control for a single column; active (accent) when a filter is set. */
function ColumnFilterControl<T>({ kind, label, column, fixedOptions }: ColumnFilterControlProps<T>) {
  const raw = column.getFilterValue()
  const current = typeof raw === 'string' ? raw : ''
  const isActive = current !== ''

  const options = useMemo<SelectOption[]>(() => {
    if (kind !== 'select') return []
    if (fixedOptions) return [{ value: SELECT_ALL_VALUE, label: 'All' }, ...fixedOptions]
    const values = Array.from(column.getFacetedUniqueValues().keys())
      .map((value) => String(value))
      .filter((value) => value !== '')
      .sort((a, b) => a.localeCompare(b))
    return [{ value: SELECT_ALL_VALUE, label: 'All' }, ...values.map((value) => ({ value, label: value }))]
  }, [kind, column, fixedOptions])

  return (
    <Popover
      trigger={
        <button
          type="button"
          aria-label={`Filter ${label}`}
          aria-pressed={isActive}
          className={cn(
            'inline-flex h-5 w-5 items-center justify-center rounded-sm hover:bg-surface-subtle focus:outline-none focus:ring-2 focus:ring-accent-line',
            isActive ? 'text-accent-ink' : 'text-muted hover:text-ink',
          )}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
            <path
              d="M2 3h12l-4.5 5.5V13L6.5 11.5V8.5L2 3Z"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
              fill={isActive ? 'currentColor' : 'none'}
            />
          </svg>
        </button>
      }
    >
      <div className="flex w-52 flex-col gap-2">
        {kind === 'text' ? (
          <Input
            aria-label={`Filter ${label}`}
            placeholder={`Filter ${label}…`}
            value={current}
            onChange={(event) => column.setFilterValue(event.target.value || undefined)}
            className="h-[var(--size-control-sm)]"
          />
        ) : (
          <Select
            aria-label={`Filter ${label}`}
            options={options}
            value={current === '' ? SELECT_ALL_VALUE : current}
            onValueChange={(value) => column.setFilterValue(value === SELECT_ALL_VALUE ? undefined : value)}
          />
        )}
        <button
          type="button"
          onClick={() => column.setFilterValue(undefined)}
          disabled={!isActive}
          className="self-start text-small text-muted hover:text-ink disabled:opacity-40"
        >
          Clear filter
        </button>
      </div>
    </Popover>
  )
}

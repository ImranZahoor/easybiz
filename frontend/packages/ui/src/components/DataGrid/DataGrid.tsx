import { useMemo, useRef, useState, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type FilterFn,
  type RowData,
  type RowSelectionState,
  type SortingFn,
  type SortingState,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from '../../cn'
import { Checkbox } from '../Checkbox/Checkbox'
import { EmptyState } from '../EmptyState/EmptyState'
import { Input } from '../Input/Input'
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
  /** Contributes this column's text to the global filter match. */
  filterValue?: (row: T) => string
  width?: number | string
}

export interface DataGridProps<T> {
  /** Keep this referentially stable (e.g. `useMemo`) — a new identity rebuilds the table's column model. */
  columns: DataGridColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  loading?: boolean
  emptyLabel?: string
  onRowClick?: (row: T) => void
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
  selectedKeys?: Set<string>
  onSelectionChange?: (rows: T[]) => void
  /** Rendered in the selection toolbar while rows are selected. */
  bulkActions?: ReactNode
  initialSort?: { id: string; desc: boolean }
  className?: string
}

const SELECT_COLUMN_ID = '__select__'
const SKELETON_ROW_COUNT = 4
/** Initial virtualizer row-height estimate; keep in sync with theme.css `--size-row-min`. */
const ROW_HEIGHT = 32

/**
 * Dense TanStack-backed data table: numeric-aware sorting, a case-insensitive global filter
 * across columns, row selection with an ink bulk-action toolbar, clickable + keyboard-operable
 * rows, and empty/loading states. The body is row-virtualized (TanStack Virtual) so only the
 * visible window plus overscan is in the DOM; sort/filter/selection still operate on the full set.
 */
export function DataGrid<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyLabel = 'No records',
  onRowClick,
  globalFilter,
  onGlobalFilterChange,
  searchPlaceholder,
  filters,
  actions,
  selectable = false,
  selectedKeys,
  onSelectionChange,
  bulkActions,
  initialSort,
  className,
}: DataGridProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(() =>
    initialSort ? [{ id: initialSort.id, desc: initialSort.desc }] : [],
  )
  const [internalSelection, setInternalSelection] = useState<RowSelectionState>({})
  const [internalFilter, setInternalFilter] = useState('')

  // Controlled `globalFilter` wins; otherwise DataGrid owns the filter for its toolbar search.
  const resolvedFilter = globalFilter ?? internalFilter
  function handleFilterChange(value: string) {
    if (onGlobalFilterChange) onGlobalFilterChange(value)
    else setInternalFilter(value)
  }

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
          // Select-all toggles only the filtered-visible rows, never filter-hidden ones.
          const filtered = table.getFilteredRowModel().rows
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
        meta: { align: column.align, mono: column.mono, width: column.width },
        header: ({ column: tsColumn }) =>
          column.sortable ? (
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
    state: { sorting, rowSelection, globalFilter: resolvedFilter },
    getRowId: (row) => rowKey(row),
    enableRowSelection: selectable,
    enableSortingRemoval: false,
    globalFilterFn,
    onSortingChange: setSorting,
    onRowSelectionChange: (updater) => {
      const next = typeof updater === 'function' ? updater(rowSelection) : updater
      if (!isControlledSelection) setInternalSelection(next)
      emitSelection(next)
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  })

  const modelRows = table.getRowModel().rows
  const selectedCount = Object.values(rowSelection).filter(Boolean).length
  const colSpan = columnDefs.length

  // Virtualize the FILTERED + SORTED row model; sort/filter run over the full dataset upstream.
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowVirtualizer = useVirtualizer({
    count: modelRows.length,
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

  return (
    <div className={cn('w-full', className)}>
      {/* One bar at a time in the same slot: the ink selection bar while rows are selected,
          otherwise the normal filters/search/actions toolbar. */}
      {selectedCount > 0 ? (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-md bg-ink px-3 py-2 text-on-ink">
          <p className="text-body font-medium">{selectedCount} selected</p>
          {bulkActions && <div className="flex items-center gap-2">{bulkActions}</div>}
        </div>
      ) : hasToolbar ? (
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {filters}
            {searchPlaceholder !== undefined && (
              <Input
                type="search"
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={resolvedFilter}
                onChange={(event) => handleFilterChange(event.target.value)}
                className="h-[var(--size-control-sm)] w-56"
              />
            )}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      ) : null}
      <div ref={scrollRef} className="max-h-[32rem] w-full overflow-auto">
        <table className="w-full border-collapse text-body">
          <thead className="sticky top-0 z-10 bg-surface">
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
            ) : (
              <>
                {paddingTop > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={colSpan} style={{ height: paddingTop }} />
                  </tr>
                )}
                {virtualRows.map((virtualRow) => {
                  const row = modelRows[virtualRow.index]!
                  const selected = row.getIsSelected()
                  return (
                  <tr
                    key={row.id}
                    data-testid="datagrid-row"
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    data-selected={selected || undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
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
                              onRowClick(row.original)
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      'h-[var(--size-row-min)] border-b border-line',
                      selected && 'bg-accent-wash',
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
                })}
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
    </div>
  )
}

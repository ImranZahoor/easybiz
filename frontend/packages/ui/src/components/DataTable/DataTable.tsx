import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../cn'
import { Checkbox } from '../Checkbox/Checkbox'
import { EmptyState } from '../EmptyState/EmptyState'
import { Skeleton } from '../Skeleton/Skeleton'

export interface DataTableColumn<Row> {
  key: string
  header: string
  render?: (row: Row) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** Renders the cell in the mono "data-number" style used for codes/numbers in tables. */
  mono?: boolean
  /** Shows a clickable header + sort indicator; actual sorting is owned by the caller via `onSortChange`. */
  sortable?: boolean
}

export interface DataTableSort {
  key: string
  direction: 'asc' | 'desc'
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[]
  rows: Row[]
  /** Stable identity per row — defaults to row index. */
  rowKey?: (row: Row, index: number) => string
  selectable?: boolean
  /**
   * Controlled selection: when provided, these row keys (see `rowKey`) are the source of truth
   * and internal selection state is ignored. Pass `[]` to clear. Omit for uncontrolled behavior.
   */
  selectedKeys?: string[] | Set<string>
  /** Fires with the full set of currently-selected rows; caller derives any "n selected" summary. */
  onSelectionChange?: (selectedRows: Row[]) => void
  sort?: DataTableSort | null
  onSortChange?: (key: string) => void
  emptyLabel?: string
  loading?: boolean
  /** Per-row actions slot, e.g. "Reject…" / "Approve" buttons. */
  rowActions?: (row: Row) => ReactNode
  /**
   * Makes each row clickable (e.g. to open a detail panel). Clicks on the selection
   * checkbox cell and the `rowActions` cell are excluded — those keep their own behavior.
   */
  onRowClick?: (row: Row) => void
  className?: string
}

const SKELETON_ROW_COUNT = 4

/**
 * Generic dense data table (row-min 32). Selectable rows surface a header select-all +
 * per-row Checkbox; selection is reported to the caller as full row objects. Sortable columns
 * show a click target + indicator; EmptyState renders when `rows` is empty, Skeleton rows while
 * `loading`. Horizontal overflow is contained in a wrapping `overflow-x-auto` div.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  selectable = false,
  selectedKeys: controlledKeys,
  onSelectionChange,
  sort = null,
  onSortChange,
  emptyLabel = 'No records',
  loading = false,
  rowActions,
  onRowClick,
  className,
}: DataTableProps<Row>) {
  const resolveKey = rowKey ?? ((_row: Row, index: number) => String(index))

  // One-time dev warning: index-positional keys silently mis-track selection once rows reorder.
  const warnedRef = useRef(false)
  useEffect(() => {
    const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV
    if (
      env !== 'production' &&
      !warnedRef.current &&
      selectable &&
      !rowKey &&
      columns.some((column) => column.sortable)
    ) {
      warnedRef.current = true
      // eslint-disable-next-line no-console
      console.warn(
        'DataTable: selectable + sortable columns without a `rowKey` fall back to positional keys; ' +
          'selection will follow row position, not identity, after a sort. Pass a stable `rowKey`.',
      )
    }
  }, [selectable, rowKey, columns])

  const [internalKeys, setInternalKeys] = useState<Set<string>>(new Set())
  const isControlled = controlledKeys !== undefined
  const selectedKeys = useMemo(
    () => (isControlled ? new Set(controlledKeys) : internalKeys),
    [isControlled, controlledKeys, internalKeys],
  )

  const keyedRows = useMemo(
    () => rows.map((row, index) => ({ row, key: resolveKey(row, index) })),
    [rows, resolveKey],
  )

  function emitSelection(nextKeys: Set<string>) {
    if (!isControlled) setInternalKeys(nextKeys)
    const selectedRows = keyedRows.filter(({ key }) => nextKeys.has(key)).map(({ row }) => row)
    onSelectionChange?.(selectedRows)
  }

  function toggleRow(key: string) {
    const next = new Set(selectedKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    emitSelection(next)
  }

  function toggleAll() {
    if (keyedRows.length > 0 && selectedKeys.size === keyedRows.length) {
      emitSelection(new Set())
    } else {
      emitSelection(new Set(keyedRows.map(({ key }) => key)))
    }
  }

  const allSelected = keyedRows.length > 0 && selectedKeys.size === keyedRows.length
  const someSelected = selectedKeys.size > 0 && !allSelected
  const colSpan = columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0)

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line text-left">
            {selectable && (
              <th scope="col" className="h-[var(--size-row-min)] w-8 px-2">
                <Checkbox
                  aria-label="Select all rows"
                  checked={someSelected ? 'indeterminate' : allSelected}
                  onCheckedChange={toggleAll}
                />
              </th>
            )}
            {columns.map((column) => {
              const isSorted = sort?.key === column.key
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    'h-[var(--size-row-min)] px-2 text-label font-bold uppercase text-muted',
                    column.align === 'right' && 'text-right',
                    column.align === 'center' && 'text-center',
                  )}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => onSortChange?.(column.key)}
                      className="inline-flex items-center gap-1 text-label font-bold uppercase text-muted hover:text-ink"
                    >
                      <span>{column.header}</span>
                      {isSorted && sort && (
                        <span aria-hidden="true">{sort.direction === 'asc' ? '▲' : '▼'}</span>
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              )
            })}
            {rowActions && (
              <th scope="col" className="h-[var(--size-row-min)] px-2">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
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
          ) : keyedRows.length === 0 ? (
            <tr>
              <td colSpan={colSpan} className="p-6">
                <EmptyState title={emptyLabel} />
              </td>
            </tr>
          ) : (
            keyedRows.map(({ row, key }) => {
              const selected = selectedKeys.has(key)
              return (
                <tr
                  key={key}
                  data-selected={selected || undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  // Keyboard operability (WCAG 2.1.1): a clickable row is reachable via Tab and
                  // activates on Enter/Space, like a button. Space is preventDefault'd so it
                  // activates instead of scrolling the page.
                  role={onRowClick ? 'button' : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            // Ignore keys bubbling up from an inner control (checkbox, action
                            // button) — only a keypress on the row itself opens the panel.
                            if (event.currentTarget !== event.target) return
                            event.preventDefault()
                            onRowClick(row)
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    'h-[var(--size-row-min)] border-b border-line',
                    selected && 'bg-accent-wash',
                    onRowClick && 'cursor-pointer',
                  )}
                >
                  {selectable && (
                    // Stop the checkbox cell from also triggering the row click — selecting
                    // a row must not open a detail panel.
                    <td className="px-2" onClick={(event) => event.stopPropagation()}>
                      <Checkbox aria-label="Select row" checked={selected} onCheckedChange={() => toggleRow(key)} />
                    </td>
                  )}
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-2 py-1.5 text-body text-ink',
                        column.mono && 'font-mono text-data-number',
                        column.align === 'right' && 'text-right',
                        column.align === 'center' && 'text-center',
                      )}
                    >
                      {column.render
                        ? column.render(row)
                        : String((row as unknown as Record<string, unknown>)[column.key] ?? '')}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="px-2 py-1.5 text-right" onClick={(event) => event.stopPropagation()}>
                      {rowActions(row)}
                    </td>
                  )}
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}

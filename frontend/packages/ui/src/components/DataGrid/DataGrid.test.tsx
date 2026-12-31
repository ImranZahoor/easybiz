import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DataGrid, type DataGridColumn } from './DataGrid'
import { setupVirtualizerStub } from '../../testing/virtualizerStub'

const ROW_PX = 32
const VIEWPORT_PX = 400

setupVirtualizerStub(VIEWPORT_PX, 800, ROW_PX)

/**
 * jsdom has no `matchMedia`, so `useIsMobile()` resolves to 'desktop' by default — every test
 * outside this file's "card mode" describe hits the table path unchanged. This installs a stub
 * for the `md`/`lg` queries `useBreakpoint` reads, fixed at the mobile tier (mirrors the shape of
 * apps/shell's `mockMatchMedia` test helper, inlined here since ui tests don't share that file).
 */
function stubMobileMatchMedia() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false, // both `(min-width: 768px)` and `(min-width: 1024px)` are false → mobile tier
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

interface Row {
  id: string
  name: string
  amount: number
  note: string
}

const rows: Row[] = [
  { id: 'a', name: 'Zoe', amount: 100, note: 'alpha' },
  { id: 'b', name: 'Amy', amount: 9, note: 'beta' },
]

const columns: DataGridColumn<Row>[] = [
  {
    id: 'name',
    header: 'Name',
    cell: (row) => row.name,
    sortable: true,
    sortValue: (row) => row.name,
    filterValue: (row) => row.name,
  },
  {
    id: 'amount',
    header: 'Amount',
    align: 'right',
    mono: true,
    cell: (row) => row.amount.toFixed(2),
    sortable: true,
    sortValue: (row) => row.amount,
    filterValue: (row) => String(row.amount),
  },
  {
    id: 'note',
    header: 'Note',
    cell: (row) => row.note,
  },
]

function bodyRows() {
  // Drop the header row; return the remaining (data) rows.
  return screen.getAllByRole('row').slice(1)
}

describe('DataGrid', () => {
  it('renders a header per column and a row per item', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
    expect(bodyRows()).toHaveLength(2)
    expect(screen.getByText('Zoe')).toBeInTheDocument()
    expect(screen.getByText('Amy')).toBeInTheDocument()
  })

  it('toggles a sortable header asc→desc and reorders rows by sortValue (numeric)', async () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
    const amountHeader = screen.getByRole('button', { name: /Amount/ })

    // Ascending: 9 (Amy) before 100 (Zoe) — proves a numeric, not lexical, sort.
    await userEvent.click(amountHeader)
    let data = bodyRows()
    expect(within(data[0]!).getByText('Amy')).toBeInTheDocument()
    expect(within(data[1]!).getByText('Zoe')).toBeInTheDocument()
    expect(amountHeader).toHaveTextContent('▲')

    // Descending: 100 (Zoe) before 9 (Amy).
    await userEvent.click(amountHeader)
    data = bodyRows()
    expect(within(data[0]!).getByText('Zoe')).toBeInTheDocument()
    expect(within(data[1]!).getByText('Amy')).toBeInTheDocument()
    expect(amountHeader).toHaveTextContent('▼')
  })

  it('seeds the initial sort from initialSort', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} initialSort={{ id: 'amount', desc: false }} />)
    const data = bodyRows()
    expect(within(data[0]!).getByText('Amy')).toBeInTheDocument()
  })

  it('renders a non-sortable header as an inert label, not a button', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
    expect(screen.queryByRole('button', { name: /Note/ })).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Note' })).toBeInTheDocument()
  })

  it('shows a neutral sort affordance on a sortable-but-unsorted column and none on a non-sortable one', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)

    // Sortable + unsorted → the dim ⇅ affordance, not an active arrow.
    const nameHeader = screen.getByRole('button', { name: /Name/ })
    expect(nameHeader).toHaveTextContent('⇅')
    expect(nameHeader).not.toHaveTextContent('▲')
    expect(nameHeader).not.toHaveTextContent('▼')

    // Non-sortable column carries no affordance glyph at all.
    const noteHeader = screen.getByRole('columnheader', { name: 'Note' })
    expect(noteHeader).not.toHaveTextContent('⇅')
    expect(noteHeader).not.toHaveTextContent('▲')
    expect(noteHeader).not.toHaveTextContent('▼')
  })

  it('narrows rows by any filterValue via the controlled globalFilter (case-insensitive)', () => {
    const { rerender } = render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} globalFilter="amy" />)
    expect(screen.getByText('Amy')).toBeInTheDocument()
    expect(screen.queryByText('Zoe')).not.toBeInTheDocument()

    // Case-insensitive match.
    rerender(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} globalFilter="ZOE" />)
    expect(screen.getByText('Zoe')).toBeInTheDocument()
    expect(screen.queryByText('Amy')).not.toBeInTheDocument()

    // Matches a non-name column's filterValue (amount).
    rerender(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} globalFilter="100" />)
    expect(screen.getByText('Zoe')).toBeInTheDocument()
    expect(screen.queryByText('Amy')).not.toBeInTheDocument()
  })

  it('renders a toolbar search (when searchPlaceholder is set) that DataGrid owns and uses to narrow rows', async () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} searchPlaceholder="Search…" />)
    const search = screen.getByRole('searchbox', { name: 'Search…' })
    expect(bodyRows()).toHaveLength(2)

    await userEvent.type(search, 'amy')
    expect(search).toHaveValue('amy') // DataGrid owns the value.
    expect(screen.getByText('Amy')).toBeInTheDocument()
    expect(screen.queryByText('Zoe')).not.toBeInTheDocument()
  })

  it('renders the filters and actions slots in the toolbar', () => {
    render(
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        filters={<button>All</button>}
        actions={<button>New entry</button>}
      />,
    )
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New entry' })).toBeInTheDocument()
  })

  it('renders no toolbar row when none of searchPlaceholder/filters/actions is set', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('swaps the toolbar for the ink selection bar while rows are selected', async () => {
    render(
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        selectable
        searchPlaceholder="Search…"
        actions={<button>New entry</button>}
        bulkActions={<button>Archive</button>}
      />,
    )
    // Nothing selected → the normal toolbar (search + actions) is shown.
    expect(screen.getByRole('searchbox', { name: 'Search…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New entry' })).toBeInTheDocument()
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()

    // Select a row → the ink bar replaces the toolbar; search + actions are hidden.
    await userEvent.click(screen.getAllByRole('checkbox')[1]!)
    expect(screen.getByText(/1 selected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New entry' })).not.toBeInTheDocument()
  })

  it('reports the selected rows and shows the bulk-action toolbar', async () => {
    const onSelectionChange = vi.fn()
    render(
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        selectable
        onSelectionChange={onSelectionChange}
        bulkActions={<button>Archive</button>}
      />,
    )
    // [0] = select-all header checkbox, [1] = first data row.
    const checkboxes = screen.getAllByRole('checkbox')
    await userEvent.click(checkboxes[1]!)

    expect(onSelectionChange).toHaveBeenLastCalledWith([rows[0]])
    expect(screen.getByText(/1 selected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
  })

  it('reflects controlled selectedKeys into the checkboxes', () => {
    render(
      <DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} selectable selectedKeys={new Set(['a'])} />,
    )
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]!).toBeChecked() // Zoe (id a)
    expect(checkboxes[2]!).not.toBeChecked() // Amy (id b)
  })

  it('fires onRowClick on click and on Enter/Space, but not from the checkbox cell', async () => {
    const onRowClick = vi.fn()
    render(
      <DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} selectable onRowClick={onRowClick} />,
    )

    // Click a data cell → fires with that row.
    await userEvent.click(screen.getByText('Zoe'))
    expect(onRowClick).toHaveBeenCalledTimes(1)
    expect(onRowClick).toHaveBeenLastCalledWith(rows[0])

    // Keyboard activation on the focused row.
    const firstRow = screen.getByText('Zoe').closest('tr') as HTMLElement
    expect(firstRow).toHaveAttribute('role', 'button')
    expect(firstRow).toHaveAttribute('tabindex', '0')
    firstRow.focus()
    await userEvent.keyboard('{Enter}')
    expect(onRowClick).toHaveBeenCalledTimes(2)
    await userEvent.keyboard(' ')
    expect(onRowClick).toHaveBeenCalledTimes(3)

    // The selection checkbox cell is excluded.
    await userEvent.click(screen.getAllByRole('checkbox')[1]!)
    expect(onRowClick).toHaveBeenCalledTimes(3)
  })

  it('shows the empty state for no rows and for an empty filtered result', () => {
    const { rerender } = render(
      <DataGrid columns={columns} rows={[]} rowKey={(r) => r.id} emptyLabel="Nothing here" />,
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()

    rerender(
      <DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} emptyLabel="Nothing here" globalFilter="zzz" />,
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.queryByText('Zoe')).not.toBeInTheDocument()
  })

  it('renders skeleton rows while loading, instead of row content', () => {
    render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} loading />)
    expect(screen.queryByText('Zoe')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  describe('row virtualization', () => {
    const bigRows: Row[] = Array.from({ length: 5000 }, (_, i) => ({
      id: String(i),
      name: `Name ${i}`,
      amount: 5000 - i, // insertion order is DESC by amount; ASC sort must reorder.
      note: `note ${i}`,
    }))

    it('renders only a small window of a 5,000-row dataset, keeping the header', () => {
      render(<DataGrid columns={columns} rows={bigRows} rowKey={(r) => r.id} paginated={false} />)
      const rendered = screen.getAllByTestId('datagrid-row')
      expect(rendered.length).toBeGreaterThan(0)
      expect(rendered.length).toBeLessThan(100)
      expect(rendered.length).not.toBe(5000)
      // Header survives outside the virtualized body.
      expect(screen.getAllByRole('columnheader')).toHaveLength(3)
      expect(screen.getByRole('button', { name: /Amount/ })).toBeInTheDocument()
    })

    it('sorts the full 5,000-row set, not just the rendered window', async () => {
      render(<DataGrid columns={columns} rows={bigRows} rowKey={(r) => r.id} paginated={false} />)
      // Unsorted: insertion order → first row is amount 5000 (Name 0).
      expect(within(screen.getAllByTestId('datagrid-row')[0]!).getByText('Name 0')).toBeInTheDocument()

      // Ascending by amount → the global minimum (amount 1, Name 4999) must surface first,
      // proving the sort ran over all 5k rows rather than only the visible window.
      await userEvent.click(screen.getByRole('button', { name: /Amount/ }))
      expect(within(screen.getAllByTestId('datagrid-row')[0]!).getByText('Name 4999')).toBeInTheDocument()
    })

    it('keeps a row selected after it scrolls out of the rendered window', async () => {
      const onSelectionChange = vi.fn()
      render(
        <DataGrid
          columns={columns}
          rows={bigRows}
          rowKey={(r) => r.id}
          selectable
          onSelectionChange={onSelectionChange}
          paginated={false}
        />,
      )
      // Select row 0 (Name 0) while it is in the initial window; checkbox[0] is select-all.
      await userEvent.click(screen.getAllByRole('checkbox')[1]!)
      expect(onSelectionChange).toHaveBeenLastCalledWith([bigRows[0]])
      expect(screen.getByText(/1 selected/)).toBeInTheDocument()

      // Scroll far down so the virtualizer drops row 0 from the DOM.
      const scroller = screen.getByRole('table').parentElement as HTMLElement
      fireEvent.scroll(scroller, { target: { scrollTop: ROW_PX * 400 } })
      expect(screen.queryByText('Name 0')).not.toBeInTheDocument()

      // Selection is keyed by row id over the full model, so it survives the unmount:
      // the toolbar count holds and no spurious deselect was emitted.
      expect(screen.getByText(/1 selected/)).toBeInTheDocument()
      expect(onSelectionChange).toHaveBeenLastCalledWith([bigRows[0]])
    })
  })

  describe('per-column filtering', () => {
    interface FRow {
      id: string
      name: string
      status: string
    }
    const fRows: FRow[] = [
      { id: '1', name: 'Alpha', status: 'open' },
      { id: '2', name: 'Beta', status: 'closed' },
      { id: '3', name: 'Gamma', status: 'open' },
    ]
    const fColumns: DataGridColumn<FRow>[] = [
      {
        id: 'name',
        header: 'Name',
        cell: (row) => row.name,
        filter: 'text',
        filterValue: (row) => row.name,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (row) => row.status,
        filter: 'select',
        filterValue: (row) => row.status,
      },
    ]

    it('narrows rows via a text column funnel → popover input', async () => {
      const user = userEvent.setup()
      render(<DataGrid columns={fColumns} rows={fRows} rowKey={(r) => r.id} />)
      expect(bodyRows()).toHaveLength(3)

      await user.click(screen.getByRole('button', { name: 'Filter Name' }))
      const input = screen.getByRole('textbox', { name: 'Filter Name' })
      await user.type(input, 'Alp')
      expect(screen.getByText('Alpha')).toBeInTheDocument()
      expect(screen.queryByText('Beta')).not.toBeInTheDocument()
      expect(screen.queryByText('Gamma')).not.toBeInTheDocument()
    })

    it('shows the distinct faceted values + All in a select column and narrows to equal matches', async () => {
      const user = userEvent.setup()
      render(<DataGrid columns={fColumns} rows={fRows} rowKey={(r) => r.id} />)

      await user.click(screen.getByRole('button', { name: 'Filter Status' }))
      const select = screen.getByRole('combobox', { name: 'Filter Status' })
      await user.click(select)
      // Distinct values present (open, closed) + the All clear option.
      expect(screen.getByRole('option', { name: 'All' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'open' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'closed' })).toBeInTheDocument()

      await user.click(screen.getByRole('option', { name: 'closed' }))
      expect(screen.getByText('Beta')).toBeInTheDocument()
      expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
      expect(screen.queryByText('Gamma')).not.toBeInTheDocument()
    })

    it('offers fixed filterOptions (with labels) even for values absent from the rows', async () => {
      const user = userEvent.setup()
      const cols: DataGridColumn<FRow>[] = [
        fColumns[0]!,
        {
          id: 'status', header: 'Status', cell: (r) => r.status, filter: 'select',
          filterValue: (r) => r.status,
          filterOptions: [
            { value: 'open', label: 'Open' },
            { value: 'closed', label: 'Closed' },
            { value: 'archived', label: 'Archived' },  // not present in fRows
          ],
        },
      ]
      render(<DataGrid columns={cols} rows={fRows} rowKey={(r) => r.id} />)
      await user.click(screen.getByRole('button', { name: 'Filter Status' }))
      await user.click(screen.getByRole('combobox', { name: 'Filter Status' }))
      expect(screen.getByRole('option', { name: 'Archived' })).toBeInTheDocument()  // the full set
      expect(screen.getByRole('option', { name: 'Open' })).toBeInTheDocument()
    })

    it('marks the funnel active when a filter is set and clears it via reset', async () => {
      const user = userEvent.setup()
      render(<DataGrid columns={fColumns} rows={fRows} rowKey={(r) => r.id} />)
      const funnel = screen.getByRole('button', { name: 'Filter Name' })
      expect(funnel).toHaveAttribute('aria-pressed', 'false')

      await user.click(funnel)
      await user.type(screen.getByRole('textbox', { name: 'Filter Name' }), 'Alp')
      expect(funnel).toHaveAttribute('aria-pressed', 'true')
      expect(bodyRows()).toHaveLength(1)

      await user.click(screen.getByRole('button', { name: 'Clear filter' }))
      expect(funnel).toHaveAttribute('aria-pressed', 'false')
      expect(bodyRows()).toHaveLength(3)
    })

    it('composes a column filter with the global search (AND)', async () => {
      const user = userEvent.setup()
      // Global search "a" matches Alpha + Gamma + Beta (all contain 'a'); the status=open
      // column filter then narrows to Alpha + Gamma.
      render(<DataGrid columns={fColumns} rows={fRows} rowKey={(r) => r.id} globalFilter="a" />)
      expect(bodyRows()).toHaveLength(3)

      await user.click(screen.getByRole('button', { name: 'Filter Status' }))
      await user.click(screen.getByRole('combobox', { name: 'Filter Status' }))
      await user.click(screen.getByRole('option', { name: 'open' }))

      expect(screen.getByText('Alpha')).toBeInTheDocument()
      expect(screen.getByText('Gamma')).toBeInTheDocument()
      expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    })

    it('filters the full 5,000-row virtualized model, not just the rendered window', async () => {
      const user = userEvent.setup()
      const bigRows: FRow[] = Array.from({ length: 5000 }, (_, i) => ({
        id: String(i),
        name: `Name ${i}`,
        status: i % 2 === 0 ? 'open' : 'closed',
      }))
      render(<DataGrid columns={fColumns} rows={bigRows} rowKey={(r) => r.id} />)

      // Target a row far beyond the rendered window to prove the filter spans the full model.
      await user.click(screen.getByRole('button', { name: 'Filter Name' }))
      await user.type(screen.getByRole('textbox', { name: 'Filter Name' }), 'Name 4999')
      expect(within(screen.getAllByTestId('datagrid-row')[0]!).getByText('Name 4999')).toBeInTheDocument()
      expect(screen.getAllByTestId('datagrid-row')).toHaveLength(1)
    })
  })

  it('select-all over an active filter toggles only the filtered-visible rows', async () => {
    const onSelectionChange = vi.fn()
    // Filter to the single visible row (Amy, id b); Zoe is hidden by the filter.
    render(
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        selectable
        globalFilter="amy"
        onSelectionChange={onSelectionChange}
      />,
    )
    // Only Amy is visible.
    expect(screen.getByText('Amy')).toBeInTheDocument()
    expect(screen.queryByText('Zoe')).not.toBeInTheDocument()

    // [0] = select-all header checkbox.
    await userEvent.click(screen.getAllByRole('checkbox')[0]!)
    // Emits only the filtered row, never the hidden Zoe.
    expect(onSelectionChange).toHaveBeenLastCalledWith([rows[1]])
  })

  describe('pagination', () => {
    const manyRows: Row[] = Array.from({ length: 15 }, (_, i) => ({
      id: String(i),
      name: `Row ${i}`,
      amount: i,
      note: `note ${i}`,
    }))

    it('client mode: pages a >10-row dataset, Prev/Next navigate, and the summary is correct', async () => {
      render(<DataGrid columns={columns} rows={manyRows} rowKey={(r) => r.id} />)

      // Page 1 of a 15-row set: rows 0-9, summary "1–10 of 15".
      expect(bodyRows()).toHaveLength(10)
      expect(screen.getByText('Row 0')).toBeInTheDocument()
      expect(screen.queryByText('Row 10')).not.toBeInTheDocument()
      expect(screen.getByText('1–10 of 15')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Prev' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()

      // Page 2: rows 10-14, summary "11–15 of 15".
      await userEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(bodyRows()).toHaveLength(5)
      expect(screen.getByText('Row 10')).toBeInTheDocument()
      expect(screen.queryByText('Row 0')).not.toBeInTheDocument()
      expect(screen.getByText('11–15 of 15')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

      await userEvent.click(screen.getByRole('button', { name: 'Prev' }))
      expect(screen.getByText('Row 0')).toBeInTheDocument()
    })

    it('selects all rows across pages and keeps selections when navigating', async () => {
      const onSelectionChange = vi.fn()
      render(
        <DataGrid
          columns={columns}
          rows={manyRows}
          rowKey={(r) => r.id}
          selectable
          onSelectionChange={onSelectionChange}
        />,
      )
      // Select-all covers the whole filtered set, not just the visible page.
      await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
      expect(onSelectionChange).toHaveBeenLastCalledWith(manyRows)
      // Page 2's rows carry the selection forward (checkboxes stay checked).
      await userEvent.click(screen.getByRole('button', { name: 'Next' }))
      for (const checkbox of screen.getAllByRole('checkbox', { name: 'Select row' })) {
        expect(checkbox).toBeChecked()
      }
    })

    it('resets to page 1 when a per-column filter is applied on a later page', async () => {
      const user = userEvent.setup()
      const filterCols: DataGridColumn<Row>[] = [
        { id: 'name', header: 'Name', cell: (r) => r.name, filter: 'text', filterValue: (r) => r.name },
      ]
      render(<DataGrid columns={filterCols} rows={manyRows} rowKey={(r) => r.id} />)

      await user.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getByText('Row 10')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Filter Name' }))
      await user.type(screen.getByRole('textbox', { name: 'Filter Name' }), 'Row 12')
      // Narrowed to one row → the page index reset to 1 (that row shows, no out-of-range empty page).
      expect(screen.getByText('Row 12')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument()
    })

    it('hides the pager for a dataset of 10 rows or fewer', () => {
      render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
      expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    })

    it('resets to page 1 when the search filter changes', async () => {
      render(<DataGrid columns={columns} rows={manyRows} rowKey={(r) => r.id} searchPlaceholder="Search…" />)

      await userEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getByText('Row 10')).toBeInTheDocument()

      // Narrow to a single row — only one page remains, and it must include that row,
      // proving the page index was reset rather than staying on the (now out-of-range) page 2.
      await userEvent.type(screen.getByRole('searchbox', { name: 'Search…' }), 'Row 12')
      expect(screen.getByText('Row 12')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument()
    })

    it('paginated={false} renders all rows with no pager (old infinite-scroll behavior)', () => {
      render(<DataGrid columns={columns} rows={manyRows} rowKey={(r) => r.id} paginated={false} />)
      expect(bodyRows()).toHaveLength(15)
      expect(screen.getByText('Row 14')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    })

    it('server mode: renders the given page verbatim (no client slicing) and drives Prev/Next via onPageChange', async () => {
      const onPageChange = vi.fn()
      const serverRows = [manyRows[5]!, manyRows[6]!] // an arbitrary 2-row "page" from the server
      render(
        <DataGrid
          columns={columns}
          rows={serverRows}
          rowKey={(r) => r.id}
          pageCount={3}
          page={1}
          onPageChange={onPageChange}
        />,
      )

      // Exactly the given rows, not re-sliced to pageSize.
      expect(bodyRows()).toHaveLength(2)
      expect(screen.getByText('Row 5')).toBeInTheDocument()
      expect(screen.getByText('Row 6')).toBeInTheDocument()
      expect(screen.getByText('Page 2 of 3')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onPageChange).toHaveBeenLastCalledWith(2)
      await userEvent.click(screen.getByRole('button', { name: 'Prev' }))
      expect(onPageChange).toHaveBeenLastCalledWith(0)

      // Rows are unchanged — DataGrid never slices server-mode data itself.
      expect(bodyRows()).toHaveLength(2)
    })

    it('server mode: hides the pager when pageCount is 1 or fewer', () => {
      render(
        <DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} pageCount={1} page={0} onPageChange={vi.fn()} />,
      )
      expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    })
  })

  describe('card mode (mobile)', () => {
    it('renders rows as cards, not a table', () => {
      stubMobileMatchMedia()
      render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} />)
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      const cards = screen.getAllByTestId('datagrid-card')
      expect(cards).toHaveLength(2)
      expect(screen.getByText('Zoe')).toBeInTheDocument()
      expect(screen.getByText('Amy')).toBeInTheDocument()
      // Auto-built card: remaining columns show as label/value rows.
      expect(within(cards[0]!).getByText('Amount')).toBeInTheDocument()
      expect(within(cards[0]!).getByText('100.00')).toBeInTheDocument()
    })

    it('calls onRowClick when a card is tapped', async () => {
      stubMobileMatchMedia()
      const onRowClick = vi.fn()
      render(<DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={onRowClick} />)
      await userEvent.click(screen.getByText('Zoe'))
      expect(onRowClick).toHaveBeenCalledWith(rows[0])
    })

    it("toggles a selectable card's checkbox without triggering onRowClick", async () => {
      stubMobileMatchMedia()
      const onRowClick = vi.fn()
      const onSelectionChange = vi.fn()
      render(
        <DataGrid
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          selectable
          onRowClick={onRowClick}
          onSelectionChange={onSelectionChange}
        />,
      )
      // [0] = select-all bar checkbox, [1] = first card's checkbox.
      await userEvent.click(screen.getAllByRole('checkbox')[1]!)
      expect(onSelectionChange).toHaveBeenLastCalledWith([rows[0]])
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it('still shows the pager for a >10-row dataset', async () => {
      stubMobileMatchMedia()
      const manyRows: Row[] = Array.from({ length: 15 }, (_, i) => ({
        id: String(i),
        name: `Row ${i}`,
        amount: i,
        note: `note ${i}`,
      }))
      render(<DataGrid columns={columns} rows={manyRows} rowKey={(r) => r.id} />)
      expect(screen.getAllByTestId('datagrid-card')).toHaveLength(10)
      expect(screen.getByText('1–10 of 15')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getAllByTestId('datagrid-card')).toHaveLength(5)
      expect(screen.getByText('11–15 of 15')).toBeInTheDocument()
    })

    it('uses the renderCard override instead of the auto-built card', () => {
      stubMobileMatchMedia()
      render(
        <DataGrid
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          renderCard={(row) => <div>Custom card: {row.name}</div>}
        />,
      )
      expect(screen.getByText('Custom card: Zoe')).toBeInTheDocument()
      expect(screen.getByText('Custom card: Amy')).toBeInTheDocument()
    })

    it('shows emptyLabel for no rows', () => {
      stubMobileMatchMedia()
      render(<DataGrid columns={columns} rows={[]} rowKey={(r) => r.id} emptyLabel="Nothing here" />)
      expect(screen.getByText('Nothing here')).toBeInTheDocument()
      expect(screen.queryAllByTestId('datagrid-card')).toHaveLength(0)
    })
  })
})

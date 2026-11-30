import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DataTable, type DataTableColumn } from './DataTable'

afterEach(() => {
  cleanup()
})

interface Row {
  id: string
  employee: string
  hours: number
}

const rows: Row[] = [
  { id: '1', employee: 'Hira Qureshi', hours: 7.5 },
  { id: '2', employee: 'Sam Malik', hours: 8.0 },
]

const columns: DataTableColumn<Row>[] = [
  { key: 'employee', header: 'Employee' },
  { key: 'hours', header: 'Hours', align: 'right', mono: true, sortable: true },
]

describe('DataTable', () => {
  it('renders proper table semantics', () => {
    render(<DataTable columns={columns} rows={rows} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')).toHaveLength(2)
    expect(screen.getAllByRole('row')).toHaveLength(3) // header + 2 data rows
    expect(screen.getByText('Hira Qureshi')).toBeInTheDocument()
  })

  it('selects a row and reports the selection', async () => {
    const onSelectionChange = vi.fn()
    render(<DataTable columns={columns} rows={rows} selectable onSelectionChange={onSelectionChange} />)
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]).toBeDefined()
    await userEvent.click(checkboxes[1]!)
    expect(onSelectionChange).toHaveBeenCalledWith([{ id: '1', employee: 'Hira Qureshi', hours: 7.5 }])
  })

  it('unselecting the only selected row reports an empty selection', async () => {
    const onSelectionChange = vi.fn()
    render(<DataTable columns={columns} rows={rows} selectable onSelectionChange={onSelectionChange} />)
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]).toBeDefined()
    await userEvent.click(checkboxes[1]!)
    await userEvent.click(checkboxes[1]!)
    expect(onSelectionChange).toHaveBeenLastCalledWith([])
  })

  it('selects every row via the header select-all checkbox', async () => {
    const onSelectionChange = vi.fn()
    render(<DataTable columns={columns} rows={rows} selectable onSelectionChange={onSelectionChange} />)
    const headerCheckbox = screen.getAllByRole('checkbox')[0]
    expect(headerCheckbox).toBeDefined()
    await userEvent.click(headerCheckbox!)
    expect(onSelectionChange).toHaveBeenCalledWith(rows)
  })

  it('shows the empty state with no rows', () => {
    render(<DataTable columns={columns} rows={[]} emptyLabel="Nothing is waiting" />)
    expect(screen.getByText('Nothing is waiting')).toBeInTheDocument()
  })

  it('shows skeleton rows while loading, instead of row content', () => {
    render(<DataTable columns={columns} rows={rows} loading />)
    expect(screen.queryByText('Hira Qureshi')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('toggles sort via the sortable column header and shows the indicator', async () => {
    const onSortChange = vi.fn()
    render(
      <DataTable
        columns={columns}
        rows={rows}
        onSortChange={onSortChange}
        sort={{ key: 'hours', direction: 'asc' }}
      />,
    )
    const sortButton = screen.getByRole('button', { name: /Hours/ })
    await userEvent.click(sortButton)
    expect(onSortChange).toHaveBeenCalledWith('hours')
    expect(sortButton).toHaveTextContent('▲')
  })

  it('warns when selectable + sortable columns are used without a stable rowKey', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<DataTable columns={columns} rows={rows} selectable />)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('rowKey'))
    warn.mockRestore()
  })

  it('does not warn when a stable rowKey is supplied', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<DataTable columns={columns} rows={rows} selectable rowKey={(row) => row.id} />)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('keeps selection tied to row identity across a reorder when given a stable rowKey', async () => {
    const onSelectionChange = vi.fn()
    const rowKey = (row: Row) => row.id
    const { rerender } = render(
      <DataTable
        columns={columns}
        rows={rows}
        selectable
        rowKey={rowKey}
        onSelectionChange={onSelectionChange}
      />,
    )
    // Select the first row (Hira Qureshi, id "1").
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]).toBeDefined()
    await userEvent.click(checkboxes[1]!)
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ id: '1', employee: 'Hira Qureshi', hours: 7.5 }])

    // Simulate a sort that reverses row order; the same object (id "1") must stay selected.
    const reordered = [...rows].reverse()
    rerender(
      <DataTable
        columns={columns}
        rows={reordered}
        selectable
        rowKey={rowKey}
        onSelectionChange={onSelectionChange}
      />,
    )
    // Hira is now the second data row; its checkbox must still be checked, Sam's must not.
    const afterCheckboxes = screen.getAllByRole('checkbox')
    // afterCheckboxes[0] = select-all, [1] = Sam (id 2), [2] = Hira (id 1)
    expect(afterCheckboxes[1]).toBeDefined()
    expect(afterCheckboxes[2]).toBeDefined()
    expect(afterCheckboxes[1]!).not.toBeChecked()
    expect(afterCheckboxes[2]!).toBeChecked()
  })

  it('renders controlled selection from selectedKeys and clears when the prop becomes empty', () => {
    const { rerender } = render(
      <DataTable columns={columns} rows={rows} selectable rowKey={(row) => row.id} selectedKeys={['1']} />,
    )
    let checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]!).toBeChecked() // Hira (id 1)
    expect(checkboxes[2]!).not.toBeChecked() // Sam (id 2)

    rerender(<DataTable columns={columns} rows={rows} selectable rowKey={(row) => row.id} selectedKeys={[]} />)
    checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes[1]!).not.toBeChecked()
    expect(checkboxes[2]!).not.toBeChecked()
  })

  it('renders per-row actions', () => {
    render(<DataTable columns={columns} rows={rows} rowActions={(row) => <button>Approve {row.employee}</button>} />)
    expect(screen.getByRole('button', { name: 'Approve Hira Qureshi' })).toBeInTheDocument()
  })

  it('fires onRowClick for a cell click but not for the checkbox or a row action', async () => {
    const onRowClick = vi.fn()
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        selectable
        onRowClick={onRowClick}
        rowActions={(row) => <button>Approve {row.employee}</button>}
      />,
    )

    // A click on a data cell fires onRowClick with that row.
    await userEvent.click(screen.getByText('Hira Qureshi'))
    expect(onRowClick).toHaveBeenCalledTimes(1)
    expect(onRowClick).toHaveBeenCalledWith({ id: '1', employee: 'Hira Qureshi', hours: 7.5 })

    // The selection checkbox is excluded.
    await userEvent.click(screen.getAllByRole('checkbox')[1]!)
    expect(onRowClick).toHaveBeenCalledTimes(1)

    // A row action is excluded.
    await userEvent.click(screen.getByRole('button', { name: 'Approve Hira Qureshi' }))
    expect(onRowClick).toHaveBeenCalledTimes(1)
  })

  it('makes clickable rows keyboard-operable and activates on Enter and Space', async () => {
    const onRowClick = vi.fn()
    render(<DataTable columns={columns} rows={rows} rowKey={(row) => row.id} onRowClick={onRowClick} />)

    // The clickable row is focusable and exposed with an activation role.
    const firstRow = screen.getByText('Hira Qureshi').closest('tr') as HTMLElement
    expect(firstRow).toHaveAttribute('role', 'button')
    expect(firstRow).toHaveAttribute('tabindex', '0')

    firstRow.focus()
    await userEvent.keyboard('{Enter}')
    expect(onRowClick).toHaveBeenCalledTimes(1)
    expect(onRowClick).toHaveBeenLastCalledWith({ id: '1', employee: 'Hira Qureshi', hours: 7.5 })

    await userEvent.keyboard(' ')
    expect(onRowClick).toHaveBeenCalledTimes(2)
  })

  it('does not fire onRowClick for a keydown originating in the checkbox cell', async () => {
    const onRowClick = vi.fn()
    render(
      <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} selectable onRowClick={onRowClick} />,
    )

    const checkbox = screen.getAllByRole('checkbox')[1]!
    checkbox.focus()
    // Enter/Space on the checkbox must not bubble up into a row activation.
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    expect(onRowClick).not.toHaveBeenCalled()
  })
})

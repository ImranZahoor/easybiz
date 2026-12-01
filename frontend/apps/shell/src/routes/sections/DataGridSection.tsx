import { useState } from 'react'
import { Button, DataGrid, Input, StatusChip, type DataGridColumn } from '@easybiz/ui'
import { Section, Example } from './Section'

interface EntryRow {
  id: string
  employee: string
  date: string
  hours: number
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
}

const rows: EntryRow[] = [
  { id: '1', employee: 'Hira Qureshi', date: 'Mon 23 Nov', hours: 7.5, status: 'approved' },
  { id: '2', employee: 'Sam Malik', date: 'Tue 24 Nov', hours: 8.0, status: 'submitted' },
  { id: '3', employee: 'Omar Farooq', date: 'Wed 25 Nov', hours: 6.5, status: 'draft' },
  { id: '4', employee: 'Ayesha Khan', date: 'Thu 26 Nov', hours: 9.0, status: 'rejected' },
]

const columns: DataGridColumn<EntryRow>[] = [
  {
    id: 'employee',
    header: 'Employee',
    cell: (row) => row.employee,
    sortable: true,
    sortValue: (row) => row.employee,
    filterValue: (row) => row.employee,
    filter: 'text',
  },
  {
    id: 'date',
    header: 'Date',
    cell: (row) => row.date,
    filterValue: (row) => row.date,
  },
  {
    id: 'hours',
    header: 'Hours',
    align: 'right',
    mono: true,
    cell: (row) => row.hours.toFixed(1),
    sortable: true,
    sortValue: (row) => row.hours,
    filterValue: (row) => String(row.hours),
  },
  {
    id: 'status',
    header: 'Status',
    cell: (row) => <StatusChip status={row.status} />,
    filterValue: (row) => row.status,
    filter: 'select',
  },
]

export function DataGridSection() {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  return (
    <Section
      title="DataGrid"
      description="TanStack-backed dense table: numeric-aware sorting, global filter, selection with bulk-action toolbar."
    >
      <Example label="Built-in toolbar · search + actions">
        <div className="w-[32rem] max-w-full">
          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            searchPlaceholder="Search entries…"
            actions={<Button size="sm">New entry</Button>}
            initialSort={{ id: 'hours', desc: true }}
          />
        </div>
      </Example>
      <Example label="Sortable · filterable · selectable">
        <div className="w-[32rem] max-w-full space-y-2">
          <Input
            placeholder="Filter entries…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            globalFilter={query}
            selectable
            selectedKeys={selected}
            onSelectionChange={(selectedRows) => setSelected(new Set(selectedRows.map((row) => row.id)))}
            initialSort={{ id: 'hours', desc: true }}
            bulkActions={
              <>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
                <Button size="sm">Approve selected</Button>
              </>
            }
          />
        </div>
      </Example>
      <Example label="Loading">
        <div className="w-80">
          <DataGrid columns={columns} rows={[]} rowKey={(row) => row.id} loading />
        </div>
      </Example>
      <Example label="Empty">
        <div className="w-80">
          <DataGrid columns={columns} rows={[]} rowKey={(row) => row.id} emptyLabel="No entries this week" />
        </div>
      </Example>
    </Section>
  )
}

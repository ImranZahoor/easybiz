import { useState } from 'react'
import { DataTable, StatusChip, type DataTableColumn, type DataTableSort } from '@easybiz/ui'
import { Section, Example } from './Section'

interface EntryRow {
  id: string
  date: string
  hours: number
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
}

const rows: EntryRow[] = [
  { id: '1', date: 'Mon 23 Nov', hours: 7.5, status: 'approved' },
  { id: '2', date: 'Tue 24 Nov', hours: 8.0, status: 'submitted' },
  { id: '3', date: 'Wed 25 Nov', hours: 6.5, status: 'draft' },
]

const columns: DataTableColumn<EntryRow>[] = [
  { key: 'date', header: 'Date', sortable: true },
  { key: 'hours', header: 'Hours', align: 'right', mono: true, render: (row) => row.hours.toFixed(1) },
  { key: 'status', header: 'Status', render: (row) => <StatusChip status={row.status} /> },
]

export function DataTableSection() {
  const [sort, setSort] = useState<DataTableSort | null>({ key: 'date', direction: 'asc' })

  return (
    <Section title="DataTable" description="Dense, selectable table with sortable columns and loading/empty states.">
      <Example label="Default">
        <div className="w-96">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectable
            sort={sort}
            onSortChange={(key) =>
              setSort((s) => ({ key, direction: s?.direction === 'asc' ? 'desc' : 'asc' }))
            }
          />
        </div>
      </Example>
      <Example label="Loading">
        <div className="w-64">
          <DataTable columns={columns} rows={[]} loading />
        </div>
      </Example>
      <Example label="Empty">
        <div className="w-64">
          <DataTable columns={columns} rows={[]} emptyLabel="No entries this week" />
        </div>
      </Example>
    </Section>
  )
}

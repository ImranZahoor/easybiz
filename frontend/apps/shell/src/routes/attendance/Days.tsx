import { useMemo, useState } from 'react'
import { Badge, DataGrid, Field, Input, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type DayOut } from '@easybiz/api-client'
import { useDays } from './attendanceAdmin'

function monthStart(): string {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
}

function hm(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export function Days() {
  const [start, setStart] = useState(monthStart)
  const [end, setEnd] = useState(() => new Date().toISOString().slice(0, 10))
  const { data, isLoading } = useDays({ start, end })
  const rows = data ?? []

  const columns = useMemo<DataGridColumn<DayOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, cell: (d) => d.work_date },
      { id: 'employee', header: 'Employee', cell: (d) => <span className="font-mono text-xs">{d.employee_id.slice(0, 8)}</span> },
      { id: 'in', header: 'In', cell: (d) => (d.first_in ? d.first_in.slice(11, 16) : '—') },
      { id: 'out', header: 'Out', cell: (d) => (d.last_out ? d.last_out.slice(11, 16) : '—') },
      { id: 'worked', header: 'Worked', align: 'right', cell: (d) => hm(d.worked_minutes) },
      { id: 'late', header: 'Late', align: 'right', cell: (d) => (d.late_minutes ? hm(d.late_minutes) : '—') },
      { id: 'short', header: 'Short', align: 'right', cell: (d) => (d.short_minutes ? hm(d.short_minutes) : '—') },
      { id: 'ot', header: 'OT', align: 'right', cell: (d) => (d.overtime_minutes ? hm(d.overtime_minutes) : '—') },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (d) => d.status, cell: (d) => <Badge>{d.status}</Badge> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Attendance']} title="Attendance" count={rows.length}>
      <div className="mb-4 flex gap-3">
        <Field label="From"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <DataGrid columns={columns} rows={rows} rowKey={(d) => d.id} loading={isLoading}
        searchPlaceholder="Filter by employee" pageSize={20} emptyLabel="No attendance in range" />
    </PageLayout>
  )
}

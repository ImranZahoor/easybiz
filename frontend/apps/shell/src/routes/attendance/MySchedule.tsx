import { useMemo, useState } from 'react'
import { Badge, DataGrid, Field, Input, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type ScheduleDayOut } from '@easybiz/api-client'
import { useMySchedule } from './attendanceAdmin'

function today(): string {
  return new Date().toISOString().slice(0, 10)
}
function inDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

const SOURCE_LABEL: Record<string, { text: string; variant: 'accent' | 'neutral' }> = {
  roster: { text: 'date override', variant: 'accent' },
  default: { text: 'default shift', variant: 'neutral' },
  off: { text: 'off', variant: 'neutral' },
}

export function MySchedule() {
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(() => inDays(30))
  const { data, isFetching } = useMySchedule({ start, end })
  const rows = data ?? []

  const columns = useMemo<DataGridColumn<ScheduleDayOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, cell: (r) => r.work_date },
      { id: 'shift', header: 'Shift', cell: (r) => (r.shift_name ? <span className="font-semibold text-ink">{r.shift_name}</span> : '—') },
      { id: 'time', header: 'Code', mono: true, cell: (r) => r.shift_code ?? '—' },
      { id: 'source', header: '', cell: (r) => <Badge variant={SOURCE_LABEL[r.source]?.variant ?? 'neutral'}>{SOURCE_LABEL[r.source]?.text ?? r.source}</Badge> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'My schedule']} title="My schedule">
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.work_date}
        loading={isFetching}
        filters={(
          <div className="flex items-end gap-2">
            <Field label="From"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="To"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
        )}
        pageSize={31}
        emptyLabel="No shifts scheduled in this range"
      />
    </PageLayout>
  )
}

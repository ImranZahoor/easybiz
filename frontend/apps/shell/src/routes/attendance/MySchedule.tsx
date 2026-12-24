import { useMemo } from 'react'
import { Badge, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type EmployeeShiftOut } from '@easybiz/api-client'
import { useMyShifts } from './attendanceAdmin'

export function MySchedule() {
  const { data, isFetching } = useMyShifts()
  const rows = data ?? []
  // rows are newest-effective first; the in-force one is the newest with no end date
  const currentId = useMemo(() => rows.find((r) => !r.effective_to)?.id, [rows])

  const columns = useMemo<DataGridColumn<EmployeeShiftOut>[]>(
    () => [
      { id: 'from', header: 'Effective from', mono: true, cell: (r) => r.effective_from },
      { id: 'to', header: 'Until', mono: true, cell: (r) => r.effective_to ?? 'ongoing' },
      { id: 'shift', header: 'Shift', cell: (r) => <span className="font-semibold text-ink">{r.shift_name ?? r.shift_code ?? '—'}</span> },
      { id: 'current', header: '', align: 'right', cell: (r) => (r.id === currentId ? <Badge variant="success">current</Badge> : null) },
    ],
    [currentId],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'My shift']} title="My shift">
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={isFetching}
        pageSize={20}
        emptyLabel="No shift assigned to you yet"
      />
    </PageLayout>
  )
}

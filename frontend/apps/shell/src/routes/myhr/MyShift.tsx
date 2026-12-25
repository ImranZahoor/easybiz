import { useMemo } from 'react'
import { Badge, DataGrid, type DataGridColumn } from '@easybiz/ui'
import { type EmployeeShiftOut } from '@easybiz/api-client'
import { useMyShifts } from '../attendance/attendanceAdmin'

/** My HR tab: the signed-in employee's own standing-shift assignments (read-only). Rendered only
 * when attendance is enabled (the `attendance.roster.read_own` permission gates the tab). */
export function MyShift() {
  const { data, isFetching } = useMyShifts()
  const rows = data ?? []
  const currentId = useMemo(() => rows.find((r) => !r.effective_to)?.id, [rows])

  const columns = useMemo<DataGridColumn<EmployeeShiftOut>[]>(
    () => [
      { id: 'from', header: 'Effective from', mono: true, sortable: true, sortValue: (r) => r.effective_from, cell: (r) => r.effective_from },
      { id: 'to', header: 'Until', mono: true, sortable: true, sortValue: (r) => r.effective_to ?? '', cell: (r) => r.effective_to ?? 'ongoing' },
      { id: 'shift', header: 'Shift', sortable: true, sortValue: (r) => r.shift_name ?? r.shift_code ?? '', filter: 'text', filterValue: (r) => r.shift_name ?? r.shift_code ?? '', cell: (r) => <span className="font-semibold text-ink">{r.shift_name ?? r.shift_code ?? '—'}</span> },
      { id: 'current', header: '', align: 'right', cell: (r) => (r.id === currentId ? <Badge variant="success">current</Badge> : null) },
    ],
    [currentId],
  )

  return (
    <DataGrid
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      loading={isFetching}
      pageSize={20}
      emptyLabel="No shift assigned to you yet"
    />
  )
}

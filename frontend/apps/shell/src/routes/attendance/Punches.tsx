import { useMemo } from 'react'
import { Badge, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type PunchOut } from '@easybiz/api-client'
import { usePunches, useDevices } from './attendanceAdmin'
import { useEmployeeNames } from './useEmployeeNames'

export function Punches() {
  const { data, isLoading } = usePunches()
  const { data: devicesData } = useDevices()
  const name = useEmployeeNames()
  const rows = data ?? []
  const deviceCode = useMemo(
    () => new Map((devicesData ?? []).map((d) => [d.id, d.code])),
    [devicesData],
  )

  const columns = useMemo<DataGridColumn<PunchOut>[]>(
    () => [
      { id: 'at', header: 'When', mono: true, cell: (p) => p.punched_at.slice(0, 16).replace('T', ' ') },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (p) => (p.employee_id ? name(p.employee_id) : p.employee_ref), cell: (p) => (p.employee_id ? <span className="font-semibold text-ink">{name(p.employee_id)}</span> : <span className="text-muted">unmatched: {p.employee_ref}</span>) },
      { id: 'direction', header: 'Direction', filter: 'select', filterValue: (p) => p.direction, cell: (p) => <Badge>{p.direction}</Badge> },
      { id: 'device', header: 'Device', cell: (p) => deviceCode.get(p.device_id) ?? `${p.device_id.slice(0, 8)}…` },
      { id: 'ref', header: 'Badge ref', mono: true, cell: (p) => p.employee_ref },
    ],
    [name, deviceCode],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Punches']} title="Punches" count={rows.length}>
      <DataGrid columns={columns} rows={rows} rowKey={(p) => p.id} loading={isLoading}
        searchPlaceholder="Filter by employee" pageSize={25} emptyLabel="No punches yet" />
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import { Badge, Button, DataGrid, PageLayout, useToast, type DataGridColumn } from '@easybiz/ui'
import { type OvertimeDayOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useApproveOvertime, useOvertime, useRejectOvertime } from './attendanceAdmin'
import { useEmployeeNames } from './useEmployeeNames'

function hours(minutes: number): string {
  return `${(minutes / 60).toFixed(2)}h`
}

const STATUS_VARIANT: Record<string, 'neutral' | 'warn' | 'success' | 'error'> = {
  pending: 'warn',
  approved: 'success',
  rejected: 'error',
}

export function Overtime() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  // The approval endpoints are gated on `overtime.read`; per-row authority (manager-or-role) is
  // enforced server-side, so a manager who lacks `overtime.approve` can still act on their reports.
  const canAct = hasPermission('attendance.overtime.read')

  const { data, isLoading, refetch } = useOvertime()
  const approve = useApproveOvertime()
  const reject = useRejectOvertime()
  const name = useEmployeeNames()
  const rows = data ?? []

  const [selected, setSelected] = useState<OvertimeDayOut[]>([])

  async function decide(dayIds: string[], action: 'approve' | 'reject') {
    if (dayIds.length === 0) return
    const mutation = action === 'approve' ? approve : reject
    let acted: OvertimeDayOut[]
    try {
      acted = await mutation.mutateAsync({ data: { day_ids: dayIds } })
    } catch (error) {
      handleMutationError(error, "Couldn't record the decision")
      return
    }
    setSelected([])
    await refetch()
    if (acted.length === 0) {
      toast.info('Nothing changed', "You're not authorised to decide those days, or they weren't pending.")
      return
    }
    toast.success(action === 'approve' ? `Approved ${acted.length}` : `Rejected ${acted.length}`)
  }

  const columns = useMemo<DataGridColumn<OvertimeDayOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, cell: (r) => r.work_date },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (r) => name(r.employee_id), cell: (r) => <span className="font-semibold text-ink">{name(r.employee_id)}</span> },
      { id: 'ot', header: 'Overtime', align: 'right', cell: (r) => hours(r.overtime_minutes) },
      { id: 'approved', header: 'Approved', align: 'right', cell: (r) => (r.overtime_status === 'approved' ? hours(r.approved_overtime_minutes) : '—') },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (r) => r.overtime_status, cell: (r) => <Badge variant={STATUS_VARIANT[r.overtime_status] ?? 'neutral'}>{r.overtime_status}</Badge> },
    ],
    [name],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Overtime']} title="Overtime" count={rows.length}>
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Filter by employee"
        selectable={canAct}
        isRowSelectable={(r) => r.overtime_status === 'pending'}
        selectedKeys={new Set(selected.map((r) => r.id))}
        onSelectionChange={setSelected}
        bulkActions={canAct ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void decide(selected.map((r) => r.id), 'approve')}>Approve</Button>
            <Button size="sm" variant="danger-outline" onClick={() => void decide(selected.map((r) => r.id), 'reject')}>Reject</Button>
          </div>
        ) : undefined}
        pageSize={20}
        emptyLabel="No overtime to review"
      />
    </PageLayout>
  )
}

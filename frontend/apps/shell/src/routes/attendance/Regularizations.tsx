import { useMemo } from 'react'
import { Badge, Button, DataGrid, PageLayout, useToast, type DataGridColumn } from '@easybiz/ui'
import { type RegularizationOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useDecideRegularization, useRegularizations } from './attendanceAdmin'
import { useEmployeeNames } from './useEmployeeNames'

export function Regularizations() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canApprove = hasPermission('attendance.regularization.approve')

  const { data, isLoading, refetch } = useRegularizations()
  const decide = useDecideRegularization()
  const name = useEmployeeNames()
  const rows = data ?? []

  async function act(reg: RegularizationOut, decision: 'approve' | 'reject') {
    try {
      await decide.mutateAsync({ regId: reg.id, params: { decision } })
    } catch (error) {
      handleMutationError(error, "Couldn't record the decision")
      return
    }
    await refetch()
    toast.success(decision === 'approve' ? 'Approved' : 'Rejected')
  }

  const columns = useMemo<DataGridColumn<RegularizationOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, cell: (r) => r.work_date },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (r) => name(r.employee_id), cell: (r) => <span className="font-semibold text-ink">{name(r.employee_id)}</span> },
      { id: 'reason', header: 'Reason', cell: (r) => r.reason || '—' },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (r) => r.status, cell: (r) => <Badge>{r.status}</Badge> },
      {
        id: 'actions', header: '', align: 'right',
        cell: (r) => (canApprove && r.status === 'pending'
          ? (
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => void act(r, 'approve')}>Approve</Button>
              <Button size="sm" variant="danger-outline" onClick={() => void act(r, 'reject')}>Reject</Button>
            </div>
          )
          : null),
      },
    ],
    [canApprove, name],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Regularizations']} title="Regularizations" count={rows.length}>
      <DataGrid columns={columns} rows={rows} rowKey={(r) => r.id} loading={isLoading}
        searchPlaceholder="Filter by employee" pageSize={12} emptyLabel="No regularization requests" />
    </PageLayout>
  )
}

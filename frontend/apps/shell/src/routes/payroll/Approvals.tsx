import { useMemo, useState } from 'react'
import {
  Button,
  DataGrid,
  Field,
  PageLayout,
  SidePanel,
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { type RunOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { taskIdByEntity, useActOnTask, useMyTasks } from '../../app/workflowTasks'
import { formatPeriod } from './payRunForm'
import { useRuns } from './payrollAdmin'

export function Approvals() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { data: runsData, isLoading, refetch } = useRuns()
  const { data: tasksData, refetch: refetchTasks } = useMyTasks('payroll.run')
  const act = useActOnTask()

  const taskByEntity = useMemo(() => taskIdByEntity(tasksData), [tasksData])
  // Only runs with a task assigned to the viewer — SoD means a run you submitted has no task for you.
  const mine = (runsData ?? []).filter((r) => r.status === 'pending_approval' && taskByEntity.has(r.id))

  const [panelRun, setPanelRun] = useState<RunOut | null>(null)
  const [comment, setComment] = useState('')

  async function decide(decision: 'approve' | 'reject') {
    if (!panelRun) return
    const taskId = taskByEntity.get(panelRun.id)
    if (!taskId) return
    if (decision === 'reject' && !comment.trim()) return
    try {
      await act.mutateAsync({ taskId, data: { decision, comment: comment.trim() } })
    } catch (error) {
      handleMutationError(error, "Couldn't record the decision")
      return
    }
    await Promise.all([refetch(), refetchTasks()])
    toast.success(decision === 'approve' ? 'Run approved' : 'Run sent back')
    setPanelRun(null)
    setComment('')
  }

  const columns = useMemo<DataGridColumn<RunOut>[]>(
    () => [
      { id: 'number', header: 'Run', mono: true, cell: (r) => r.number },
      { id: 'group', header: 'Pay group', cell: (r) => r.pay_group_code },
      { id: 'period', header: 'Period', cell: (r) => formatPeriod(r.period_start, r.period_end) },
      { id: 'employees', header: 'Employees', align: 'right', cell: (r) => r.employee_count },
      { id: 'net', header: 'Net', align: 'right', mono: true, cell: (r) => r.net },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Approvals']} title="Pay run approvals" count={mine.length}>
      <DataGrid
        columns={columns}
        rows={mine}
        rowKey={(r) => r.id}
        loading={isLoading}
        onRowClick={(r) => { setPanelRun(r); setComment('') }}
        pageSize={20}
        emptyLabel="Nothing awaiting your approval"
      />

      <SidePanel
        open={panelRun !== null}
        onOpenChange={(open) => !open && setPanelRun(null)}
        eyebrow={panelRun ? `Run · ${panelRun.number}` : undefined}
        title={panelRun ? `${panelRun.pay_group_code} · ${formatPeriod(panelRun.period_start, panelRun.period_end)}` : ''}
        footer={
          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Button variant="danger-outline" disabled={!comment.trim() || act.isPending} onClick={() => void decide('reject')}>
              Send back
            </Button>
            <Button loading={act.isPending} onClick={() => void decide('approve')}>Approve</Button>
          </div>
        }
      >
        {panelRun && (
          <div className="flex flex-col gap-4">
            <p className="text-small text-muted">
              {panelRun.employee_count} payslips · net {panelRun.net} · gross {panelRun.gross}
            </p>
            <Field label="Comment (required to send back)">
              <TextArea value={comment} onChange={(e) => setComment(e.target.value)} />
            </Field>
          </div>
        )}
      </SidePanel>
    </PageLayout>
  )
}

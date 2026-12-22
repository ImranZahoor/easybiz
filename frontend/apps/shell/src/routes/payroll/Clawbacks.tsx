import { useMemo, useState } from 'react'
import {
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { useEasybizModulesHrApiListEmployees, type ClawbackOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useApproveClawback, useCancelClawback, useClawbacks } from './payrollAdmin'

export function Clawbacks() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.clawback.manage')

  const { data, isLoading, refetch } = useClawbacks()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const approve = useApproveClawback()
  const cancel = useCancelClawback()

  const rows = data ?? []
  const employeeName = useMemo(
    () => new Map((employeesData ?? []).map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employeesData],
  )

  const [panel, setPanel] = useState<ClawbackOut | null>(null)
  const [instalment, setInstalment] = useState('')

  async function handleApprove() {
    if (!panel || instalment.trim() === '') return
    try {
      await approve.mutateAsync({ clawbackId: panel.id, data: { instalment } })
    } catch (error) {
      handleMutationError(error, "Couldn't approve clawback")
      return
    }
    await refetch()
    toast.success('Clawback approved')
    setPanel(null)
  }

  async function handleCancel(cb: ClawbackOut) {
    try {
      await cancel.mutateAsync({ clawbackId: cb.id })
    } catch (error) {
      handleMutationError(error, "Couldn't cancel clawback")
      return
    }
    await refetch()
    toast.success('Clawback cancelled')
  }

  const columns = useMemo<DataGridColumn<ClawbackOut>[]>(
    () => [
      { id: 'number', header: 'Ref', mono: true, cell: (c) => c.number || '—' },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (c) => employeeName.get(c.employee_id) ?? c.employee_id, cell: (c) => <span className="font-semibold text-ink">{employeeName.get(c.employee_id) ?? c.employee_id}</span> },
      { id: 'amount', header: 'Overpaid', align: 'right', mono: true, cell: (c) => c.amount },
      { id: 'balance', header: 'Outstanding', align: 'right', mono: true, cell: (c) => c.balance },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (c) => c.status, cell: (c) => <Badge>{c.status}</Badge> },
      {
        id: 'actions', header: '', align: 'right',
        cell: (c) => (canManage && (c.status === 'pending_approval' || c.status === 'active')
          ? (
            <div className="flex justify-end gap-2">
              {c.status === 'pending_approval' && (
                <Button size="sm" onClick={() => { setInstalment(c.amount); setPanel(c) }}>Approve</Button>
              )}
              <Button variant="danger-outline" size="sm" onClick={() => void handleCancel(c)}>Cancel</Button>
            </div>
          )
          : null),
      },
    ],
    [employeeName, canManage],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Clawbacks']} title="Overpayment clawbacks" count={rows.length}>
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        loading={isLoading}
        searchPlaceholder="Filter by employee"
        pageSize={12}
        emptyLabel="No overpayment clawbacks"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        eyebrow={panel ? `Clawback · ${panel.number}` : undefined}
        title="Approve clawback"
        onConfirm={() => void handleApprove()}
        footer={<DialogFooter primaryLabel="Approve" onCancel={() => setPanel(null)} onPrimary={() => void handleApprove()} primaryLoading={approve.isPending} primaryDisabled={instalment.trim() === ''} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Overpaid amount">
            <Input value={panel?.amount ?? ''} disabled />
          </Field>
          <Field label="Instalment / period" help="recovered each run, floor permitting; at most the overpaid amount">
            <Input value={instalment} onChange={(e) => setInstalment(e.target.value)} />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

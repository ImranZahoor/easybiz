import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { type RunOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { formatPeriod } from './payRunForm'
import { useCreateRun, usePayGroups, useRuns } from './payrollAdmin'

interface RunForm {
  pay_group_id: string
  period_start: string
  period_end: string
}

const EMPTY: RunForm = { pay_group_id: '', period_start: '', period_end: '' }

export function PayRuns() {
  const navigate = useNavigate()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.run.manage')

  const { data, isLoading } = useRuns()
  const { data: groupsData } = usePayGroups()
  const createRun = useCreateRun()
  const runs = data ?? []
  const groups = groupsData ?? []

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<RunForm>(EMPTY)

  function setField<K extends keyof RunForm>(key: K, value: RunForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const canSubmit = form.pay_group_id !== '' && form.period_start !== '' && form.period_end !== ''

  async function handleCreate() {
    if (!canSubmit) return
    try {
      const run = await createRun.mutateAsync({
        data: { pay_group_id: form.pay_group_id, period_start: form.period_start, period_end: form.period_end },
      })
      setOpen(false)
      navigate(`/payroll/pay-runs/${run.id}`)
    } catch (error) {
      handleMutationError(error, "Couldn't create pay run")
    }
  }

  const columns = useMemo<DataGridColumn<RunOut>[]>(
    () => [
      { id: 'number', header: 'Run', mono: true, filter: 'text', filterValue: (r) => r.number, cell: (r) => r.number || '—' },
      { id: 'group', header: 'Pay group', filter: 'text', filterValue: (r) => r.pay_group_code, cell: (r) => r.pay_group_code },
      { id: 'period', header: 'Period', cell: (r) => formatPeriod(r.period_start, r.period_end) },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (r) => r.status, cell: (r) => <Badge>{r.status}</Badge> },
      { id: 'employees', header: 'Employees', align: 'right', cell: (r) => r.employee_count },
      { id: 'net', header: 'Net', align: 'right', mono: true, cell: (r) => r.net },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Pay runs']} title="Pay runs" count={runs.length}>
      <DataGrid
        columns={columns}
        rows={runs}
        rowKey={(r) => r.id}
        loading={isLoading}
        onRowClick={(r) => navigate(`/payroll/pay-runs/${r.id}`)}
        searchPlaceholder="Filter by run or pay group"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setOpen(true) }}>New run</Button> : undefined}
        pageSize={12}
        emptyLabel="No pay runs yet"
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="New pay run"
        onConfirm={() => void handleCreate()}
        footer={<DialogFooter primaryLabel="Create" onCancel={() => setOpen(false)} onPrimary={() => void handleCreate()} primaryLoading={createRun.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Pay group">
            <Select options={groups.map((g) => ({ value: g.id, label: `${g.code} — ${g.name}` }))} value={form.pay_group_id} onValueChange={(v) => setField('pay_group_id', v)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Period start"><Input type="date" value={form.period_start} onChange={(e) => setField('period_start', e.target.value)} /></Field>
            <Field label="Period end"><Input type="date" value={form.period_end} onChange={(e) => setField('period_end', e.target.value)} /></Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

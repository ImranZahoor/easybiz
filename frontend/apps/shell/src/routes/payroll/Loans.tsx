import { useMemo, useState } from 'react'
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
import { useEasybizModulesHrApiListEmployees, type LoanOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCloseLoan, useCreateLoan, useLoans } from './payrollAdmin'

interface LoanForm {
  employee_id: string
  principal: string
  installment: string
  note: string
}

const EMPTY: LoanForm = { employee_id: '', principal: '', installment: '', note: '' }

export function Loans() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.loan.manage')

  const { data, isLoading, refetch } = useLoans()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const createLoan = useCreateLoan()
  const closeLoan = useCloseLoan()

  const loans = data ?? []
  const employees = employeesData ?? []
  const employeeName = useMemo(
    () => new Map(employees.map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employees],
  )

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<LoanForm>(EMPTY)

  function setField<K extends keyof LoanForm>(key: K, value: LoanForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const canSubmit = form.employee_id !== '' && form.principal.trim() !== '' && form.installment.trim() !== ''

  async function handleCreate() {
    if (!canSubmit) return
    try {
      await createLoan.mutateAsync({
        data: { employee_id: form.employee_id, principal: form.principal, installment: form.installment, note: form.note },
      })
    } catch (error) {
      handleMutationError(error, "Couldn't create loan")
      return
    }
    await refetch()
    toast.success('Loan created')
    setOpen(false)
  }

  async function handleClose(loan: LoanOut) {
    try {
      await closeLoan.mutateAsync({ loanId: loan.id })
    } catch (error) {
      handleMutationError(error, "Couldn't close loan")
      return
    }
    await refetch()
    toast.success('Loan closed')
  }

  const columns = useMemo<DataGridColumn<LoanOut>[]>(
    () => [
      { id: 'number', header: 'Loan', mono: true, cell: (l) => l.number || '—' },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (l) => employeeName.get(l.employee_id) ?? l.employee_id, cell: (l) => <span className="font-semibold text-ink">{employeeName.get(l.employee_id) ?? l.employee_id}</span> },
      { id: 'installment', header: 'Installment', align: 'right', mono: true, cell: (l) => l.installment },
      { id: 'balance', header: 'Balance', align: 'right', mono: true, cell: (l) => l.balance },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (l) => l.status, cell: (l) => <Badge>{l.status}</Badge> },
      {
        id: 'actions', header: '', align: 'right',
        cell: (l) => (canManage && l.status === 'active'
          ? <Button variant="danger-outline" size="sm" onClick={() => void handleClose(l)}>Close</Button>
          : null),
      },
    ],
    [employeeName, canManage],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Loans']} title="Loans & advances" count={loans.length}>
      <DataGrid
        columns={columns}
        rows={loans}
        rowKey={(l) => l.id}
        loading={isLoading}
        searchPlaceholder="Filter by employee"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setOpen(true) }}>New loan</Button> : undefined}
        pageSize={12}
        emptyLabel="No loans yet"
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="New loan / advance"
        onConfirm={() => void handleCreate()}
        footer={<DialogFooter primaryLabel="Create" onCancel={() => setOpen(false)} onPrimary={() => void handleCreate()} primaryLoading={createLoan.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))} value={form.employee_id} onValueChange={(v) => setField('employee_id', v)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Principal"><Input value={form.principal} onChange={(e) => setField('principal', e.target.value)} /></Field>
            <Field label="Installment / period"><Input value={form.installment} onChange={(e) => setField('installment', e.target.value)} /></Field>
          </div>
          <Field label="Note"><Input value={form.note} onChange={(e) => setField('note', e.target.value)} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import {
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
import {
  useEasybizModulesHrApiListEmployees,
  type SalaryOut,
} from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateSalary, usePayGroups, useSalaries, useStructures, useUpdateSalary } from './payrollAdmin'

const METHODS = ['bank_transfer', 'cash', 'cheque']
const BASES = ['basic', 'gross']

type PanelState = { mode: 'add' } | { mode: 'edit'; salary: SalaryOut } | null

interface SalaryForm {
  employee_id: string
  effective_from: string
  amount: string
  structure_id: string
  pay_group_id: string
  basis: string
  payment_method: string
  currency: string
}

const EMPTY: SalaryForm = {
  employee_id: '', effective_from: new Date().toISOString().slice(0, 10), amount: '',
  structure_id: '', pay_group_id: '', basis: 'basic', payment_method: 'bank_transfer', currency: 'PKR',
}

export function Salaries() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.salary.manage')

  const { data, isLoading, refetch } = useSalaries()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const { data: structuresData } = useStructures()
  const { data: groupsData } = usePayGroups()
  const createSalary = useCreateSalary()
  const updateSalary = useUpdateSalary()

  const salaries = data ?? []
  const employees = employeesData ?? []
  const structures = structuresData ?? []
  const groups = groupsData ?? []
  const employeeName = useMemo(
    () => new Map(employees.map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employees],
  )

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<SalaryForm>(EMPTY)

  function setField<K extends keyof SalaryForm>(key: K, value: SalaryForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isEdit = panel?.mode === 'edit'
  const pending = createSalary.isPending || updateSalary.isPending
  const canSubmit = form.employee_id !== '' && form.pay_group_id !== '' && form.amount.trim() !== ''

  async function handleSubmit() {
    if (!canSubmit || !panel) return
    const body = {
      employee_id: form.employee_id, effective_from: form.effective_from, amount: form.amount,
      structure_id: form.structure_id || null, pay_group_id: form.pay_group_id || null,
      basis: form.basis, payment_method: form.payment_method, currency: form.currency,
    }
    try {
      if (panel.mode === 'edit') await updateSalary.mutateAsync({ salaryId: panel.salary.id, data: body })
      else await createSalary.mutateAsync({ data: body })
    } catch (error) {
      handleMutationError(error, isEdit ? "Couldn't update salary" : "Couldn't add salary")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Salary updated' : 'Salary added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<SalaryOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (s) => employeeName.get(s.employee_id) ?? s.employee_id, cell: (s) => <span className="font-semibold text-ink">{employeeName.get(s.employee_id) ?? '—'}</span> },
      { id: 'amount', header: 'Amount', align: 'right', mono: true, cell: (s) => s.amount },
      { id: 'method', header: 'Method', filter: 'select', filterValue: (s) => s.payment_method, cell: (s) => s.payment_method },
      { id: 'from', header: 'Effective', cell: (s) => s.effective_from },
    ],
    [employeeName],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Employee salaries']} title="Employee salaries" count={salaries.length}>
      <DataGrid
        columns={columns}
        rows={salaries}
        rowKey={(s) => s.id}
        loading={isLoading}
        onRowClick={(s) => { setForm({ employee_id: s.employee_id, effective_from: s.effective_from, amount: s.amount, structure_id: s.structure_id ?? '', pay_group_id: s.pay_group_id ?? '', basis: s.basis, payment_method: s.payment_method, currency: s.currency }); setPanel({ mode: 'edit', salary: s }) }}
        searchPlaceholder="Filter by employee"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setPanel({ mode: 'add' }) }}>Assign salary</Button> : undefined}
        pageSize={12}
        emptyLabel="No salaries assigned yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? 'Edit salary' : 'Assign salary'}
        onConfirm={() => void handleSubmit()}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void handleSubmit()} primaryLoading={pending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))} value={form.employee_id} onValueChange={(v) => setField('employee_id', v)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount"><Input value={form.amount} onChange={(e) => setField('amount', e.target.value)} /></Field>
            <Field label="Effective from"><Input type="date" value={form.effective_from} onChange={(e) => setField('effective_from', e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Structure">
              <Select options={structures.map((s) => ({ value: s.id, label: s.code }))} value={form.structure_id} onValueChange={(v) => setField('structure_id', v)} />
            </Field>
            <Field label="Pay group">
              <Select options={groups.map((g) => ({ value: g.id, label: g.code }))} value={form.pay_group_id} onValueChange={(v) => setField('pay_group_id', v)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Basis">
              <Select options={BASES.map((b) => ({ value: b, label: b }))} value={form.basis} onValueChange={(v) => setField('basis', v)} />
            </Field>
            <Field label="Payment method">
              <Select options={METHODS.map((m) => ({ value: m, label: m }))} value={form.payment_method} onValueChange={(v) => setField('payment_method', v)} />
            </Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

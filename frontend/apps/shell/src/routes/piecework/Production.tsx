import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type ProductionOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogProduction, useOperations, useProduction } from './pieceworkAdmin'

/** Piecework → Production: log a worker's output (employee × operation × qty × date) and list it.
 * Manual entry now; a future production module feeds the same records via the ingest extension point. */
export function Production() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.production.manage')

  const { data, isLoading, refetch } = useProduction()
  const { data: operationsData } = useOperations()
  const { data: employeesData } = useEmployees()
  const entries = useMemo(() => data ?? [], [data])
  const operations = operationsData ?? []
  const employees = employeesData ?? []
  const log = useLogProduction()

  const empName = useMemo(() => new Map(employees.map((e) => [e.id, `${e.first_name} ${e.last_name}`])), [employees])
  const activeOps = useMemo(() => {
    const seen = new Set<string>()
    return operations.filter((o) => o.is_active && !seen.has(o.code) && seen.add(o.code))
  }, [operations])

  const [open, setOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState('')
  const [operationCode, setOperationCode] = useState('')
  const [quantity, setQuantity] = useState('')
  const [workDate, setWorkDate] = useState<Date | null>(null)
  // A fresh key per form open: a double-submit or retry of the same entry replays this key and the
  // API returns the existing row (no duplicate, no double pay); the next entry gets a new key.
  const [sourceKey, setSourceKey] = useState('')

  function openAdd() {
    setEmployeeId(''); setOperationCode(''); setQuantity(''); setWorkDate(null)
    setSourceKey(`ui:${crypto.randomUUID()}`); setOpen(true)
  }

  const canSubmit = employeeId !== '' && operationCode !== '' && quantity.trim() !== '' && workDate !== null

  async function submit() {
    if (!canSubmit) return
    try {
      await log.mutateAsync({ data: { employee_id: employeeId, operation_code: operationCode, quantity: quantity.trim(), work_date: dateToIso(workDate)!, source_key: sourceKey } })
    } catch (error) {
      handleMutationError(error, "Couldn't log production")
      return
    }
    await refetch()
    toast.success('Production logged')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<ProductionOut>[]>(() => [
    { id: 'work_date', header: 'Date', cell: (e) => e.work_date },
    { id: 'employee', header: 'Employee', cell: (e) => empName.get(e.employee_id) ?? e.employee_id },
    { id: 'operation', header: 'Operation', filter: 'text', filterValue: (e) => e.operation_code, cell: (e) => e.operation_code },
    { id: 'quantity', header: 'Quantity', align: 'right', mono: true, cell: (e) => e.quantity },
  ], [empName])

  return (
    <PageLayout breadcrumb={['Piecework', 'Production']} title="Production" count={entries.length}>
      <DataGrid columns={columns} rows={entries} rowKey={(e) => e.id} loading={isLoading}
        searchPlaceholder="Filter by operation"
        actions={canManage ? <Button onClick={openAdd}>Log production</Button> : undefined}
        pageSize={15} emptyLabel="No production logged yet" />

      <SidePanel open={open} onOpenChange={setOpen} title="Log production"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={log.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select aria-label="Employee" options={[{ value: '', label: 'Select an employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.first_name} ${e.last_name}` }))]} value={employeeId} onValueChange={setEmployeeId} />
          </Field>
          <Field label="Operation">
            <Select aria-label="Operation" options={[{ value: '', label: 'Select an operation' }, ...activeOps.map((o) => ({ value: o.code, label: `${o.code} — ${o.name}` }))]} value={operationCode} onValueChange={setOperationCode} />
          </Field>
          <Field label="Quantity"><Input value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <Field label="Work date"><DateField value={workDate} onChange={setWorkDate} aria-label="Work date" /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type RejectionOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogRejection, useOperations, useRejections } from './pieceworkAdmin'

/** Piecework → Rejections: log pieces failed at QC (worker × operation × day × qty) so piece pay is
 * on accepted output. Deleting a row un-rejects it (reworked and passed). Hours stay untouched, so the
 * minimum-wage make-up floor absorbs a reject. */
export function Rejections() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.production.manage')

  const { data, isLoading, refetch } = useRejections()
  const { data: operationsData } = useOperations()
  const { data: employeesData } = useEmployees()
  const entries = useMemo(() => data ?? [], [data])
  const operations = operationsData ?? []
  const employees = employeesData ?? []
  const log = useLogRejection()

  const empName = useMemo(() => new Map(employees.map((e) => [e.id, `${e.first_name} ${e.last_name}`])), [employees])
  const activeOps = useMemo(() => {
    const seen = new Set<string>()
    return operations.filter((o) => o.is_active && !seen.has(o.code) && seen.add(o.code))
  }, [operations])

  const [open, setOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState('')
  const [operationCode, setOperationCode] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [workDate, setWorkDate] = useState<Date | null>(null)
  // A fresh key per form open: a double-submit or retry replays it and the API returns the existing row.
  const [sourceKey, setSourceKey] = useState('')

  function openAdd() {
    setEmployeeId(''); setOperationCode(''); setQuantity(''); setReason(''); setWorkDate(null)
    setSourceKey(`ui:${crypto.randomUUID()}`); setOpen(true)
  }

  const canSubmit = employeeId !== '' && operationCode !== '' && quantity.trim() !== '' && workDate !== null

  async function submit() {
    if (!canSubmit) return
    try {
      await log.mutateAsync({ data: { employee_id: employeeId, operation_code: operationCode, quantity: quantity.trim(), work_date: dateToIso(workDate)!, reason: reason.trim(), source_key: sourceKey } })
    } catch (error) {
      handleMutationError(error, "Couldn't log rejection")
      return
    }
    await refetch()
    toast.success('Rejection logged')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<RejectionOut>[]>(() => [
    { id: 'work_date', header: 'Date', cell: (e) => e.work_date },
    { id: 'employee', header: 'Employee', cell: (e) => empName.get(e.employee_id) ?? e.employee_id },
    { id: 'operation', header: 'Operation', filter: 'text', filterValue: (e) => e.operation_code, cell: (e) => e.operation_code },
    { id: 'quantity', header: 'Rejected', align: 'right', mono: true, cell: (e) => e.quantity },
    { id: 'reason', header: 'Reason', cell: (e) => e.reason },
  ], [empName])

  return (
    <PageLayout breadcrumb={['Piecework', 'Rejections']} title="Rejections" count={entries.length}>
      <DataGrid columns={columns} rows={entries} rowKey={(e) => e.id} loading={isLoading}
        searchPlaceholder="Filter by operation"
        actions={canManage ? <Button onClick={openAdd}>Log rejection</Button> : undefined}
        pageSize={15} emptyLabel="No rejections logged yet" />

      <SidePanel open={open} onOpenChange={setOpen} title="Log rejection"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={log.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select aria-label="Employee" options={[{ value: '', label: 'Select an employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.first_name} ${e.last_name}` }))]} value={employeeId} onValueChange={setEmployeeId} />
          </Field>
          <Field label="Operation">
            <Select aria-label="Operation" options={[{ value: '', label: 'Select an operation' }, ...activeOps.map((o) => ({ value: o.code, label: `${o.code} — ${o.name}` }))]} value={operationCode} onValueChange={setOperationCode} />
          </Field>
          <Field label="Work date"><DateField value={workDate} onChange={setWorkDate} aria-label="Work date" /></Field>
          <Field label="Rejected quantity"><Input value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type WorkedHoursOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogWorkedHours, useWorkedHours } from './pieceworkAdmin'

/** Piecework → Worked hours: log a worker's hours for a day (the minimum-wage / overtime hours source
 * when the worker isn't on the attendance module). Manual entry now; the ingest seam feeds the same rows. */
export function WorkedHours() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.production.manage')

  const { data, isLoading, refetch } = useWorkedHours()
  const { data: employeesData } = useEmployees()
  const entries = useMemo(() => data ?? [], [data])
  const employees = employeesData ?? []
  const log = useLogWorkedHours()

  const empName = useMemo(() => new Map(employees.map((e) => [e.id, `${e.first_name} ${e.last_name}`])), [employees])

  const [open, setOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState('')
  const [hours, setHours] = useState('')
  const [overtimeHours, setOvertimeHours] = useState('')
  const [idleHours, setIdleHours] = useState('')
  const [workDate, setWorkDate] = useState<Date | null>(null)
  // A fresh key per form open: a double-submit or retry replays it and the API returns the existing row.
  const [sourceKey, setSourceKey] = useState('')

  function openAdd() {
    setEmployeeId(''); setHours(''); setOvertimeHours(''); setIdleHours(''); setWorkDate(null)
    setSourceKey(`ui:${crypto.randomUUID()}`); setOpen(true)
  }

  const canSubmit = employeeId !== '' && hours.trim() !== '' && workDate !== null

  async function submit() {
    if (!canSubmit) return
    try {
      await log.mutateAsync({ data: { employee_id: employeeId, hours: hours.trim(), overtime_hours: overtimeHours.trim() || '0', idle_hours: idleHours.trim() || '0', work_date: dateToIso(workDate)!, source_key: sourceKey } })
    } catch (error) {
      handleMutationError(error, "Couldn't log worked hours")
      return
    }
    await refetch()
    toast.success('Worked hours logged')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<WorkedHoursOut>[]>(() => [
    { id: 'work_date', header: 'Date', cell: (e) => e.work_date },
    { id: 'employee', header: 'Employee', cell: (e) => empName.get(e.employee_id) ?? e.employee_id },
    { id: 'hours', header: 'Hours', align: 'right', mono: true, cell: (e) => e.hours },
    { id: 'overtime_hours', header: 'Overtime', align: 'right', mono: true, cell: (e) => e.overtime_hours },
    { id: 'idle_hours', header: 'Idle', align: 'right', mono: true, cell: (e) => e.idle_hours },
  ], [empName])

  return (
    <PageLayout breadcrumb={['Piecework', 'Worked hours']} title="Worked hours" count={entries.length}>
      <DataGrid columns={columns} rows={entries} rowKey={(e) => e.id} loading={isLoading}
        actions={canManage ? <Button onClick={openAdd}>Log worked hours</Button> : undefined}
        pageSize={15} emptyLabel="No worked hours logged yet" />

      <SidePanel open={open} onOpenChange={setOpen} title="Log worked hours"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={log.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select aria-label="Employee" options={[{ value: '', label: 'Select an employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.first_name} ${e.last_name}` }))]} value={employeeId} onValueChange={setEmployeeId} />
          </Field>
          <Field label="Work date"><DateField value={workDate} onChange={setWorkDate} aria-label="Work date" /></Field>
          <Field label="Hours"><Input value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
          <Field label="Overtime hours"><Input value={overtimeHours} onChange={(e) => setOvertimeHours(e.target.value)} /></Field>
          <Field label="Idle hours" help="non-productive time, paid at min wage"><Input value={idleHours} onChange={(e) => setIdleHours(e.target.value)} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

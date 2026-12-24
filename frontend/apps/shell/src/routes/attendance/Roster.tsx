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
import { useEasybizModulesHrApiListEmployees, type ScheduleDayOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useEmployeeSchedule, useSetRoster, useShifts } from './attendanceAdmin'

function today(): string {
  return new Date().toISOString().slice(0, 10)
}
function inDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

const SOURCE_LABEL: Record<string, { text: string; variant: 'accent' | 'neutral' }> = {
  roster: { text: 'date override', variant: 'accent' },
  default: { text: 'default shift', variant: 'neutral' },
  off: { text: 'off', variant: 'neutral' },
}

export function Roster() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.roster.manage')

  const { data: shiftsData } = useShifts()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const setRoster = useSetRoster()
  const shifts = shiftsData ?? []
  const employees = employeesData ?? []
  const employeeName = useMemo(
    () => new Map(employees.map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employees],
  )

  const [viewEmployee, setViewEmployee] = useState('')
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(() => inDays(30))
  const schedule = useEmployeeSchedule(
    { employee_id: viewEmployee, start, end },
    { query: { enabled: viewEmployee !== '' } },
  )
  const rows = schedule.data ?? []

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ employee_id: '', work_date: '', shift_id: '' })
  const canSubmit = form.employee_id !== '' && form.work_date !== '' && form.shift_id !== ''

  function openAssign() {
    setForm({ employee_id: viewEmployee, work_date: '', shift_id: '' })
    setOpen(true)
  }

  async function assign() {
    if (!canSubmit) return
    try {
      await setRoster.mutateAsync({ data: form })
    } catch (error) {
      handleMutationError(error, "Couldn't set roster")
      return
    }
    toast.success('Roster set')
    setOpen(false)
    if (form.employee_id === viewEmployee) await schedule.refetch()
  }

  const columns = useMemo<DataGridColumn<ScheduleDayOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, cell: (r) => r.work_date },
      { id: 'shift', header: 'Shift', cell: (r) => (r.shift_name ? <span className="font-semibold text-ink">{r.shift_name}</span> : '—') },
      { id: 'code', header: 'Code', mono: true, cell: (r) => r.shift_code ?? '—' },
      { id: 'source', header: 'Assigned via', cell: (r) => <Badge variant={SOURCE_LABEL[r.source]?.variant ?? 'neutral'}>{SOURCE_LABEL[r.source]?.text ?? r.source}</Badge> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Roster']} title="Roster">
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.work_date}
        loading={schedule.isFetching}
        filters={(
          <div className="flex items-end gap-2">
            <Field label="Employee"><Select options={employees.map((e) => ({ value: e.id, label: employeeName.get(e.id) ?? e.id }))} value={viewEmployee} onValueChange={setViewEmployee} placeholder="Pick an employee" /></Field>
            <Field label="From"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="To"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
        )}
        actions={canManage ? <Button onClick={openAssign}>Assign shift</Button> : undefined}
        pageSize={31}
        emptyLabel={viewEmployee === '' ? 'Pick an employee to see their schedule' : 'No schedule in range'}
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="Assign a shift for a date"
        footer={<DialogFooter primaryLabel="Assign" onCancel={() => setOpen(false)} onPrimary={() => void assign()} primaryLoading={setRoster.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: employeeName.get(e.id) ?? e.id }))} value={form.employee_id} onValueChange={(v) => setForm({ ...form, employee_id: v })} />
          </Field>
          <Field label="Date"><Input type="date" value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} /></Field>
          <Field label="Shift">
            <Select options={shifts.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))} value={form.shift_id} onValueChange={(v) => setForm({ ...form, shift_id: v })} />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

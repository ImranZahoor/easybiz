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
import { useEasybizModulesHrApiListEmployees, type DayOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useDays, useRecordAttendance } from './attendanceAdmin'

function monthStart(): string {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function hm(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const EMPTY_FORM = { employee_id: '', work_date: today(), in_time: '09:00', out_time: '17:00' }

export function Days() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.day.manage')

  const [start, setStart] = useState(monthStart)
  const [end, setEnd] = useState(today)
  const { data, isLoading, refetch } = useDays({ start, end })
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const record = useRecordAttendance()

  const rows = data ?? []
  const employees = employeesData ?? []
  const employeeName = useMemo(
    () => new Map(employees.map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employees],
  )

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const canSubmit = form.employee_id !== '' && form.work_date !== ''

  async function handleRecord() {
    if (!canSubmit) return
    const iso = (t: string) => (t ? `${form.work_date}T${t}:00+00:00` : null)
    try {
      await record.mutateAsync({ data: {
        employee_id: form.employee_id, work_date: form.work_date,
        first_in: iso(form.in_time), last_out: iso(form.out_time),
      } })
    } catch (error) {
      handleMutationError(error, "Couldn't record attendance")
      return
    }
    await refetch()
    toast.success('Attendance recorded')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<DayOut>[]>(
    () => [
      { id: 'date', header: 'Date', mono: true, sortable: true, sortValue: (d) => d.work_date, filter: 'dateRange', range: { start, end }, onRangeChange: (s, e) => { setStart(s); setEnd(e) }, cell: (d) => d.work_date },
      { id: 'employee', header: 'Employee', sortable: true, sortValue: (d) => employeeName.get(d.employee_id) ?? d.employee_id, filter: 'text', filterValue: (d) => employeeName.get(d.employee_id) ?? d.employee_id, cell: (d) => <span className="font-semibold text-ink">{employeeName.get(d.employee_id) ?? `${d.employee_id.slice(0, 8)}…`}</span> },
      { id: 'in', header: 'In', cell: (d) => (d.first_in ? d.first_in.slice(11, 16) : '—') },
      { id: 'out', header: 'Out', cell: (d) => (d.last_out ? d.last_out.slice(11, 16) : '—') },
      { id: 'worked', header: 'Worked', align: 'right', sortable: true, sortValue: (d) => d.worked_minutes, cell: (d) => hm(d.worked_minutes) },
      { id: 'late', header: 'Late', align: 'right', sortable: true, sortValue: (d) => d.late_minutes, cell: (d) => (d.late_minutes ? hm(d.late_minutes) : '—') },
      { id: 'short', header: 'Short', align: 'right', sortable: true, sortValue: (d) => d.short_minutes, cell: (d) => (d.short_minutes ? hm(d.short_minutes) : '—') },
      { id: 'ot', header: 'OT', align: 'right', sortable: true, sortValue: (d) => d.overtime_minutes, cell: (d) => (d.overtime_minutes ? hm(d.overtime_minutes) : '—') },
      { id: 'status', header: 'Status', sortable: true, sortValue: (d) => d.status, filter: 'select', filterValue: (d) => d.status, cell: (d) => <Badge>{d.status}</Badge> },
    ],
    [employeeName, start, end],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Attendance']} title="Attendance" count={rows.length}>
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(d) => d.id}
        loading={isLoading}
        searchPlaceholder="Filter by employee"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY_FORM); setOpen(true) }}>Record attendance</Button> : undefined}
        pageSize={20}
        emptyLabel="No attendance in range"
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="Record attendance"
        onConfirm={() => void handleRecord()}
        footer={<DialogFooter primaryLabel="Record" onCancel={() => setOpen(false)} onPrimary={() => void handleRecord()} primaryLoading={record.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))} value={form.employee_id} onValueChange={(v) => setForm({ ...form, employee_id: v })} />
          </Field>
          <Field label="Date"><Input type="date" value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="In"><Input type="time" value={form.in_time} onChange={(e) => setForm({ ...form, in_time: e.target.value })} /></Field>
            <Field label="Out"><Input type="time" value={form.out_time} onChange={(e) => setForm({ ...form, out_time: e.target.value })} /></Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

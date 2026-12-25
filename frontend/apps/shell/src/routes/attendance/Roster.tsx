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
import { useEasybizModulesHrApiListEmployees, type EmployeeShiftOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  useAssignShift,
  useDeleteEmployeeShift,
  useEmployeeShifts,
  useShifts,
  useUpdateEmployeeShift,
} from './attendanceAdmin'

type Form = { employee_id: string; shift_id: string; effective_from: string; effective_to: string }
const EMPTY: Form = { employee_id: '', shift_id: '', effective_from: '', effective_to: '' }

export function Roster() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.roster.manage')

  const { data: shiftsData } = useShifts()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const assign = useAssignShift()
  const update = useUpdateEmployeeShift()
  const remove = useDeleteEmployeeShift()
  const shifts = shiftsData ?? []
  const employees = employeesData ?? []
  const employeeName = useMemo(
    () => new Map(employees.map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employees],
  )
  const nameOf = (id: string) => employeeName.get(id) ?? `${id.slice(0, 8)}…`

  const list = useEmployeeShifts({})
  const rows = list.data ?? []

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const valid = form.employee_id !== '' && form.shift_id !== '' && form.effective_from !== ''

  function openAssign() {
    setEditingId(null)
    setForm(EMPTY)
    setOpen(true)
  }
  function openEdit(r: EmployeeShiftOut) {
    setEditingId(r.id)
    setForm({ employee_id: r.employee_id, shift_id: r.shift_id, effective_from: r.effective_from, effective_to: r.effective_to ?? '' })
    setOpen(true)
  }

  async function save() {
    if (!valid) return
    const data = {
      employee_id: form.employee_id, shift_id: form.shift_id,
      effective_from: form.effective_from, effective_to: form.effective_to || null,
    }
    try {
      if (editingId) await update.mutateAsync({ shiftId: editingId, data })
      else await assign.mutateAsync({ data })
    } catch (error) {
      handleMutationError(error, "Couldn't save the shift assignment")
      return
    }
    await list.refetch()
    toast.success('Shift assignment saved')
    setOpen(false)
  }

  async function doRemove(r: EmployeeShiftOut) {
    try {
      await remove.mutateAsync({ shiftId: r.id })
    } catch (error) {
      handleMutationError(error, "Couldn't remove the assignment")
      return
    }
    await list.refetch()
    toast.success('Assignment removed')
  }

  const columns = useMemo<DataGridColumn<EmployeeShiftOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', sortable: true, sortValue: (r) => nameOf(r.employee_id), filter: 'text', filterValue: (r) => nameOf(r.employee_id), cell: (r) => <span className="font-semibold text-ink">{nameOf(r.employee_id)}</span> },
      { id: 'from', header: 'Effective from', mono: true, sortable: true, sortValue: (r) => r.effective_from, cell: (r) => r.effective_from },
      { id: 'to', header: 'Until', mono: true, sortable: true, sortValue: (r) => r.effective_to ?? '', cell: (r) => r.effective_to ?? 'ongoing' },
      { id: 'shift', header: 'Shift', sortable: true, sortValue: (r) => r.shift_name ?? r.shift_code ?? '', filter: 'text', filterValue: (r) => r.shift_name ?? r.shift_code ?? '', cell: (r) => r.shift_name ?? r.shift_code ?? '—' },
      {
        id: 'actions', header: '', align: 'right',
        cell: (r) => (canManage ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>Edit</Button>
            <Button size="sm" variant="danger-outline" onClick={() => void doRemove(r)}>Remove</Button>
          </div>
        ) : null),
      },
    ],
    [canManage, employeeName],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Shift assignments']} title="Shift assignments">
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.isFetching}
        searchPlaceholder="Filter by employee or shift"
        actions={canManage ? <Button onClick={openAssign}>Assign / change shift</Button> : undefined}
        pageSize={20}
        emptyLabel="No shift assignments yet"
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title={editingId ? 'Edit shift assignment' : 'Assign / change shift'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void save()} primaryLoading={assign.isPending || update.isPending} primaryDisabled={!valid} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: nameOf(e.id) }))} value={form.employee_id} onValueChange={(v) => setForm({ ...form, employee_id: v })} />
          </Field>
          <Field label="Shift">
            <Select options={shifts.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))} value={form.shift_id} onValueChange={(v) => setForm({ ...form, shift_id: v })} />
          </Field>
          <Field label="Effective from" help="e.g. the joining date, or the day the change takes effect">
            <Input type="date" value={form.effective_from} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} />
          </Field>
          <Field label="Effective to" help="blank = until further notice">
            <Input type="date" value={form.effective_to} onChange={(e) => setForm({ ...form, effective_to: e.target.value })} />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

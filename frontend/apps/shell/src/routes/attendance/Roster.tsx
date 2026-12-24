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

type Form = { shift_id: string; effective_from: string; effective_to: string }
const EMPTY: Form = { shift_id: '', effective_from: '', effective_to: '' }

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

  const [viewEmployee, setViewEmployee] = useState('')
  const list = useEmployeeShifts({ employee_id: viewEmployee }, { query: { enabled: viewEmployee !== '' } })
  const rows = list.data ?? []

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const valid = form.shift_id !== '' && form.effective_from !== ''

  function openAssign() {
    setEditingId(null)
    setForm(EMPTY)
    setOpen(true)
  }
  function openEdit(r: EmployeeShiftOut) {
    setEditingId(r.id)
    setForm({ shift_id: r.shift_id, effective_from: r.effective_from, effective_to: r.effective_to ?? '' })
    setOpen(true)
  }

  async function save() {
    if (!valid || viewEmployee === '') return
    const data = {
      employee_id: viewEmployee, shift_id: form.shift_id,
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
      { id: 'from', header: 'Effective from', mono: true, cell: (r) => r.effective_from },
      { id: 'to', header: 'Until', mono: true, cell: (r) => r.effective_to ?? 'ongoing' },
      { id: 'shift', header: 'Shift', cell: (r) => <span className="font-semibold text-ink">{r.shift_name ?? r.shift_code ?? '—'}</span> },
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
    [canManage],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Roster']} title="Shift assignments">
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.isFetching}
        filters={(
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: employeeName.get(e.id) ?? e.id }))} value={viewEmployee} onValueChange={setViewEmployee} placeholder="Pick an employee" />
          </Field>
        )}
        actions={canManage && viewEmployee !== '' ? <Button onClick={openAssign}>Assign / change shift</Button> : undefined}
        pageSize={20}
        emptyLabel={viewEmployee === '' ? 'Pick an employee to see their shift history' : 'No shift assigned yet'}
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title={editingId ? 'Edit shift assignment' : 'Assign / change shift'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void save()} primaryLoading={assign.isPending || update.isPending} primaryDisabled={!valid} />}
      >
        <div className="flex flex-col gap-4">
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

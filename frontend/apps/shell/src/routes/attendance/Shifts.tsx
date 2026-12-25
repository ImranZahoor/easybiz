import { useMemo, useState } from 'react'
import { Button, DataGrid, DialogFooter, Field, Input, PageLayout, SidePanel, useToast, type DataGridColumn } from '@easybiz/ui'
import { type ShiftOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateShift, useShifts } from './attendanceAdmin'

const EMPTY = { code: '', name: '', start_time: '09:00', end_time: '17:00', expected_minutes: '480', break_minutes: '0', grace_in_minutes: '0', grace_out_minutes: '0', min_overtime_minutes: '0', crosses_midnight: false }

export function Shifts() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.shift.manage')

  const { data, isLoading, refetch } = useShifts()
  const createShift = useCreateShift()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const shifts = data ?? []
  const canSubmit = form.code.trim() !== '' && form.name.trim() !== ''

  async function handleCreate() {
    if (!canSubmit) return
    try {
      await createShift.mutateAsync({ data: {
        code: form.code, name: form.name, start_time: form.start_time, end_time: form.end_time,
        crosses_midnight: form.crosses_midnight, break_minutes: Number(form.break_minutes),
        grace_in_minutes: Number(form.grace_in_minutes), grace_out_minutes: Number(form.grace_out_minutes),
        expected_minutes: Number(form.expected_minutes), min_overtime_minutes: Number(form.min_overtime_minutes),
      } })
    } catch (error) {
      handleMutationError(error, "Couldn't create shift")
      return
    }
    await refetch()
    toast.success('Shift created')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<ShiftOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, sortable: true, sortValue: (s) => s.code, filter: 'text', filterValue: (s) => s.code, cell: (s) => s.code },
      { id: 'name', header: 'Name', sortable: true, sortValue: (s) => s.name, filter: 'text', filterValue: (s) => s.name, cell: (s) => <span className="font-semibold text-ink">{s.name}</span> },
      { id: 'window', header: 'Window', cell: (s) => `${s.start_time}–${s.end_time}${s.crosses_midnight ? ' (+1)' : ''}` },
      { id: 'expected', header: 'Expected min', align: 'right', mono: true, sortable: true, sortValue: (s) => s.expected_minutes, cell: (s) => s.expected_minutes },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Shifts']} title="Shifts" count={shifts.length}>
      <DataGrid columns={columns} rows={shifts} rowKey={(s) => s.id} loading={isLoading}
        searchPlaceholder="Filter shifts"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setOpen(true) }}>New shift</Button> : undefined}
        pageSize={12} emptyLabel="No shifts yet" />
      <SidePanel open={open} onOpenChange={setOpen} title="New shift" onConfirm={() => void handleCreate()}
        footer={<DialogFooter primaryLabel="Create" onCancel={() => setOpen(false)} onPrimary={() => void handleCreate()} primaryLoading={createShift.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start"><Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></Field>
            <Field label="End"><Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expected minutes"><Input value={form.expected_minutes} onChange={(e) => setForm({ ...form, expected_minutes: e.target.value })} /></Field>
            <Field label="Break minutes"><Input value={form.break_minutes} onChange={(e) => setForm({ ...form, break_minutes: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Grace in"><Input value={form.grace_in_minutes} onChange={(e) => setForm({ ...form, grace_in_minutes: e.target.value })} /></Field>
            <Field label="Grace out"><Input value={form.grace_out_minutes} onChange={(e) => setForm({ ...form, grace_out_minutes: e.target.value })} /></Field>
            <Field label="OT floor"><Input value={form.min_overtime_minutes} onChange={(e) => setForm({ ...form, min_overtime_minutes: e.target.value })} /></Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

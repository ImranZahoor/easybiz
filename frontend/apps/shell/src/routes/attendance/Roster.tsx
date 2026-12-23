import { useState } from 'react'
import { Button, Card, Field, Input, PageLayout, SectionHeading, Select, useToast } from '@easybiz/ui'
import { useEasybizModulesHrApiListEmployees } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useSetRoster, useShifts } from './attendanceAdmin'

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

  const [form, setForm] = useState({ employee_id: '', work_date: '', shift_id: '' })
  const canSubmit = form.employee_id.trim() !== '' && form.work_date !== '' && form.shift_id !== ''

  async function assign() {
    if (!canSubmit) return
    try {
      await setRoster.mutateAsync({ data: form })
    } catch (error) {
      handleMutationError(error, "Couldn't set roster")
      return
    }
    toast.success('Roster set')
  }

  return (
    <PageLayout breadcrumb={['Attendance', 'Roster']} title="Roster">
      <Card>
        <SectionHeading>Assign a shift for a date</SectionHeading>
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))} value={form.employee_id} onValueChange={(v) => setForm({ ...form, employee_id: v })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><Input type="date" value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} /></Field>
            <Field label="Shift">
              <Select options={shifts.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }))} value={form.shift_id} onValueChange={(v) => setForm({ ...form, shift_id: v })} />
            </Field>
          </div>
          <div><Button onClick={() => void assign()} loading={setRoster.isPending} disabled={!canManage || !canSubmit}>Assign</Button></div>
        </div>
      </Card>
    </PageLayout>
  )
}

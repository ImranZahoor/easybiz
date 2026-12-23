import { useMemo, useState } from 'react'
import {
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  Select,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { useEasybizModulesHrApiListEmployees, type BadgeOut, type PunchOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useBadges, useCreateBadge, useUnmatchedPunches } from './attendanceAdmin'
import { useEmployeeNames } from './useEmployeeNames'

export function Badges() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.badge.manage')

  const { data: badgesData, isLoading, refetch } = useBadges()
  const { data: unmatchedData } = useUnmatchedPunches()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const createBadge = useCreateBadge()
  const name = useEmployeeNames()
  const employees = employeesData ?? []

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ employee_id: '', badge: '' })
  const badges = badgesData ?? []
  const unmatched = unmatchedData ?? []
  const canSubmit = form.employee_id.trim() !== '' && form.badge.trim() !== ''

  async function handleCreate() {
    if (!canSubmit) return
    try {
      await createBadge.mutateAsync({ data: { employee_id: form.employee_id, badge: form.badge } })
    } catch (error) {
      handleMutationError(error, "Couldn't map badge")
      return
    }
    await refetch()
    toast.success('Badge mapped')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<BadgeOut>[]>(
    () => [
      { id: 'badge', header: 'Badge', mono: true, cell: (b) => b.badge },
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (b) => name(b.employee_id), cell: (b) => <span className="font-semibold text-ink">{name(b.employee_id)}</span> },
      { id: 'scope', header: 'Scope', cell: (b) => (b.device_id ? 'device' : 'all devices') },
      { id: 'active', header: 'Active', cell: (b) => <Badge>{b.active ? 'yes' : 'no'}</Badge> },
    ],
    [name],
  )

  const unmatchedColumns = useMemo<DataGridColumn<PunchOut>[]>(
    () => [
      { id: 'ref', header: 'Badge ref', mono: true, cell: (p) => p.employee_ref },
      { id: 'at', header: 'When', cell: (p) => p.punched_at.slice(0, 16).replace('T', ' ') },
      { id: 'dir', header: 'Direction', cell: (p) => p.direction },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Badges']} title="Badge mapping" count={badges.length}>
      <DataGrid columns={columns} rows={badges} rowKey={(b) => b.id} loading={isLoading}
        searchPlaceholder="Filter badges"
        actions={canManage ? <Button onClick={() => { setForm({ employee_id: '', badge: '' }); setOpen(true) }}>Map badge</Button> : undefined}
        pageSize={10} emptyLabel="No badges mapped" />

      {unmatched.length > 0 && (
        <div className="mt-8">
          <SectionHeading>Unmatched punches ({unmatched.length})</SectionHeading>
          <DataGrid columns={unmatchedColumns} rows={unmatched} rowKey={(p) => p.id}
            pageSize={10} emptyLabel="None" />
        </div>
      )}

      <SidePanel open={open} onOpenChange={setOpen} title="Map badge to employee" onConfirm={() => void handleCreate()}
        footer={<DialogFooter primaryLabel="Map" onCancel={() => setOpen(false)} onPrimary={() => void handleCreate()} primaryLoading={createBadge.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Employee">
            <Select options={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))} value={form.employee_id} onValueChange={(v) => setForm({ ...form, employee_id: v })} />
          </Field>
          <Field label="Badge (device-local id)"><Input value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

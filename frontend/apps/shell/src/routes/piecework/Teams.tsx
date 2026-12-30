import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type PieceTeamOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useEmployees } from '../hrms/employeeAdmin'
import {
  useAddTeamMember, useCreateTeam, useEndTeamMember, useTeams, useUpdateTeam,
} from './pieceworkAdmin'

const ALLOCATION = [
  { value: 'equal', label: 'Equal split' },
  { value: 'hours_weighted', label: 'Hours-weighted' },
]

/** Piecework → Teams: lines paid on collective output. Create a team, set its split rule, and manage
 * effective-dated membership. Each member's share of team production flows into their own payslip. */
export function Teams() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.operation.manage')

  const { data, isLoading, refetch } = useTeams()
  const { data: employeesData } = useEmployees()
  const teams = useMemo(() => data ?? [], [data])
  const employees = employeesData ?? []
  const empName = useMemo(() => new Map(employees.map((e) => [e.id, `${e.first_name} ${e.last_name}`])), [employees])

  const create = useCreateTeam()
  const update = useUpdateTeam()
  const addMember = useAddTeamMember()
  const endMember = useEndTeamMember()

  const [mode, setMode] = useState<'new' | 'edit' | null>(null)
  const [editing, setEditing] = useState<PieceTeamOut | null>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [allocation, setAllocation] = useState('equal')
  // add-member sub-form
  const [memberId, setMemberId] = useState('')
  const [memberFrom, setMemberFrom] = useState<Date | null>(null)

  function openNew() {
    setMode('new'); setEditing(null); setCode(''); setName(''); setAllocation('equal')
  }
  function openEdit(team: PieceTeamOut) {
    setMode('edit'); setEditing(team); setName(team.name); setAllocation(team.allocation_method)
    setMemberId(''); setMemberFrom(null)
  }
  function close() { setMode(null); setEditing(null) }

  async function saveTeam() {
    try {
      if (mode === 'new') await create.mutateAsync({ data: { code: code.trim(), name: name.trim(), allocation_method: allocation } })
      else if (editing) await update.mutateAsync({ teamId: editing.id, data: { name: name.trim(), allocation_method: allocation } })
    } catch (error) { handleMutationError(error, "Couldn't save team"); return }
    await refetch(); toast.success('Team saved'); close()
  }

  async function submitMember() {
    if (!editing || memberId === '' || memberFrom === null) return
    try {
      await addMember.mutateAsync({ teamId: editing.id, data: { employee_id: memberId, effective_from: dateToIso(memberFrom)! } })
    } catch (error) { handleMutationError(error, "Couldn't add member"); return }
    const fresh = (await refetch()).data?.find((t) => t.id === editing.id) ?? null
    setEditing(fresh); setMemberId(''); setMemberFrom(null); toast.success('Member added')
  }

  async function endMemberAt(memberRowId: string, date: Date | null) {
    if (!editing || date === null) return
    try {
      await endMember.mutateAsync({ memberId: memberRowId, data: { effective_to: dateToIso(date)! } })
    } catch (error) { handleMutationError(error, "Couldn't end membership"); return }
    const fresh = (await refetch()).data?.find((t) => t.id === editing.id) ?? null
    setEditing(fresh); toast.success('Membership ended')
  }

  const columns = useMemo<DataGridColumn<PieceTeamOut>[]>(() => [
    { id: 'code', header: 'Code', cell: (t) => t.code },
    { id: 'name', header: 'Name', cell: (t) => t.name },
    { id: 'allocation', header: 'Split', cell: (t) => (t.allocation_method === 'equal' ? 'Equal' : 'Hours-weighted') },
    { id: 'members', header: 'Members', align: 'right', cell: (t) => String(t.members.length) },
  ], [])

  return (
    <PageLayout breadcrumb={['Piecework', 'Teams']} title="Teams" count={teams.length}>
      <DataGrid columns={columns} rows={teams} rowKey={(t) => t.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined}
        actions={canManage ? <Button onClick={openNew}>New team</Button> : undefined}
        pageSize={15} emptyLabel="No teams yet" />

      <SidePanel open={mode !== null} onOpenChange={(o) => { if (!o) close() }}
        title={mode === 'new' ? 'New team' : 'Edit team'}
        footer={<DialogFooter primaryLabel="Save" onCancel={close} onPrimary={() => void saveTeam()} primaryLoading={create.isPending || update.isPending} primaryDisabled={mode === 'new' ? code.trim() === '' || name.trim() === '' : name.trim() === ''} />}>
        <div className="flex flex-col gap-4">
          <Field label="Code"><Input value={mode === 'new' ? code : editing?.code ?? ''} onChange={(e) => setCode(e.target.value)} disabled={mode === 'edit'} /></Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Split rule">
            <Select aria-label="Split rule" options={ALLOCATION} value={allocation} onValueChange={setAllocation} />
          </Field>
          {mode === 'edit' && editing && (
            <div className="flex flex-col gap-3 border-t pt-4">
              <div className="text-sm font-medium">Members</div>
              {editing.members.map((m) => (
                <MemberRow key={m.id} label={empName.get(m.employee_id) ?? m.employee_id}
                  from={m.effective_from} to={m.effective_to} onEnd={(d) => void endMemberAt(m.id, d)} canManage={canManage} />
              ))}
              {canManage && (
                <div className="flex flex-col gap-2">
                  <Select aria-label="Add member" options={[{ value: '', label: 'Select an employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.first_name} ${e.last_name}` }))]} value={memberId} onValueChange={setMemberId} />
                  <DateField value={memberFrom} onChange={setMemberFrom} aria-label="Member from" />
                  <Button variant="secondary" onClick={() => void submitMember()} disabled={memberId === '' || memberFrom === null}>Add member</Button>
                </div>
              )}
            </div>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

function MemberRow({ label, from, to, onEnd, canManage }: {
  label: string; from: string; to: string | null; onEnd: (d: Date | null) => void; canManage: boolean
}) {
  const [ending, setEnding] = useState(false)
  const [date, setDate] = useState<Date | null>(null)
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{label} <span className="opacity-60">({from}{to ? ` – ${to}` : ''})</span></span>
      {canManage && to === null && !ending && <Button variant="ghost" onClick={() => setEnding(true)}>End</Button>}
      {ending && (
        <span className="flex items-center gap-1">
          <DateField value={date} onChange={setDate} aria-label="End date" />
          <Button variant="ghost" onClick={() => { onEnd(date); setEnding(false) }} disabled={date === null}>OK</Button>
        </span>
      )}
    </div>
  )
}

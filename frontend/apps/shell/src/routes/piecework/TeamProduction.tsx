import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type PieceTeamProductionOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useLogTeamProduction, useOperations, useTeamProduction, useTeams } from './pieceworkAdmin'

/** Piecework → Team production: log a team's collective output (team × operation × qty × day). Split
 * among the team's members by its rule at pay time. */
export function TeamProduction() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.production.manage')

  const { data, isLoading, refetch } = useTeamProduction()
  const { data: teamsData } = useTeams()
  const { data: operationsData } = useOperations()
  const entries = useMemo(() => data ?? [], [data])
  const teams = teamsData ?? []
  const operations = operationsData ?? []

  const teamName = useMemo(() => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])), [teams])
  const activeOps = useMemo(() => {
    const seen = new Set<string>()
    return operations.filter((o) => o.is_active && !seen.has(o.code) && seen.add(o.code))
  }, [operations])

  const [open, setOpen] = useState(false)
  const [teamId, setTeamId] = useState('')
  const [operationCode, setOperationCode] = useState('')
  const [quantity, setQuantity] = useState('')
  const [workDate, setWorkDate] = useState<Date | null>(null)
  const [sourceKey, setSourceKey] = useState('')

  function openAdd() {
    setTeamId(''); setOperationCode(''); setQuantity(''); setWorkDate(null)
    setSourceKey(`ui:${crypto.randomUUID()}`); setOpen(true)
  }

  const canSubmit = teamId !== '' && operationCode !== '' && quantity.trim() !== '' && workDate !== null

  async function submit() {
    if (!canSubmit) return
    try {
      await log.mutateAsync({ data: { team_id: teamId, operation_code: operationCode, quantity: quantity.trim(), work_date: dateToIso(workDate)!, source_key: sourceKey } })
    } catch (error) {
      handleMutationError(error, "Couldn't log team production")
      return
    }
    await refetch()
    toast.success('Team production logged')
    setOpen(false)
  }
  const log = useLogTeamProduction()

  const columns = useMemo<DataGridColumn<PieceTeamProductionOut>[]>(() => [
    { id: 'work_date', header: 'Date', cell: (e) => e.work_date },
    { id: 'team', header: 'Team', cell: (e) => teamName.get(e.team_id) ?? e.team_id },
    { id: 'operation', header: 'Operation', filter: 'text', filterValue: (e) => e.operation_code, cell: (e) => e.operation_code },
    { id: 'quantity', header: 'Quantity', align: 'right', mono: true, cell: (e) => e.quantity },
  ], [teamName])

  return (
    <PageLayout breadcrumb={['Piecework', 'Team production']} title="Team production" count={entries.length}>
      <DataGrid columns={columns} rows={entries} rowKey={(e) => e.id} loading={isLoading}
        searchPlaceholder="Filter by operation"
        actions={canManage ? <Button onClick={openAdd}>Log team production</Button> : undefined}
        pageSize={15} emptyLabel="No team production logged yet" />

      <SidePanel open={open} onOpenChange={setOpen} title="Log team production"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={log.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Team">
            <Select aria-label="Team" options={[{ value: '', label: 'Select a team' }, ...teams.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` }))]} value={teamId} onValueChange={setTeamId} />
          </Field>
          <Field label="Operation">
            <Select aria-label="Operation" options={[{ value: '', label: 'Select an operation' }, ...activeOps.map((o) => ({ value: o.code, label: `${o.code} — ${o.name}` }))]} value={operationCode} onValueChange={setOperationCode} />
          </Field>
          <Field label="Work date"><DateField value={workDate} onChange={setWorkDate} aria-label="Work date" /></Field>
          <Field label="Quantity"><Input value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

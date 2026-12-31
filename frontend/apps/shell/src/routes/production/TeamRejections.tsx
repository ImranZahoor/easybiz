import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type TeamRejectionOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { OrgUnitSelect, useOrgUnitNames } from '../org/OrgUnitSelect'
import { useLogTeamRejection, useOperations, useTeamRejections } from './productionAdmin'

/** Production → Team rejections: pieces failed at QC from a line's collective output. Netted out of the
 * line's team output, lowering the pool and every member's piece-pay share. */
export function TeamRejections() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('production.manage')

  const { data, isLoading, refetch } = useTeamRejections()
  const { data: operationsData } = useOperations()
  const entries = useMemo(() => data ?? [], [data])
  const operations = operationsData ?? []
  const log = useLogTeamRejection()
  const orgUnitNames = useOrgUnitNames()
  const activeOps = useMemo(() => operations.filter((o) => o.is_active), [operations])

  const [open, setOpen] = useState(false)
  const [orgUnitId, setOrgUnitId] = useState('')
  const [operationCode, setOperationCode] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [workDate, setWorkDate] = useState<Date | null>(null)
  const [sourceKey, setSourceKey] = useState('')

  function openAdd() {
    setOrgUnitId(''); setOperationCode(''); setQuantity(''); setReason(''); setWorkDate(null)
    setSourceKey(`ui:${crypto.randomUUID()}`); setOpen(true)
  }

  const canSubmit = orgUnitId !== '' && operationCode !== '' && quantity.trim() !== '' && workDate !== null

  async function submit() {
    if (!canSubmit) return
    try {
      await log.mutateAsync({ data: { org_unit_id: orgUnitId, operation_code: operationCode, quantity: quantity.trim(), work_date: dateToIso(workDate)!, reason: reason.trim(), source_key: sourceKey } })
    } catch (error) {
      handleMutationError(error, "Couldn't log team rejection")
      return
    }
    await refetch()
    toast.success('Team rejection logged')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<TeamRejectionOut>[]>(() => [
    { id: 'work_date', header: 'Date', cell: (e) => e.work_date },
    { id: 'org_unit', header: 'Line (org unit)', cell: (e) => orgUnitNames.get(e.org_unit_id) ?? e.org_unit_id },
    { id: 'operation', header: 'Operation', filter: 'text', filterValue: (e) => e.operation_code, cell: (e) => e.operation_code },
    { id: 'quantity', header: 'Rejected', align: 'right', mono: true, cell: (e) => e.quantity },
    { id: 'reason', header: 'Reason', cell: (e) => e.reason },
  ], [orgUnitNames])

  return (
    <PageLayout breadcrumb={['Production', 'Team rejections']} title="Team rejections" count={entries.length}>
      <DataGrid columns={columns} rows={entries} rowKey={(e) => e.id} loading={isLoading}
        searchPlaceholder="Filter by operation"
        actions={canManage ? <Button onClick={openAdd}>Log team rejection</Button> : undefined}
        pageSize={15} emptyLabel="No team rejections logged yet" />

      <SidePanel open={open} onOpenChange={setOpen} title="Log team rejection"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={log.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Line (org unit)"><OrgUnitSelect value={orgUnitId} onValueChange={setOrgUnitId} /></Field>
          <Field label="Operation">
            <Select aria-label="Operation" options={[{ value: '', label: 'Select an operation' }, ...activeOps.map((o) => ({ value: o.code, label: `${o.code} — ${o.name}` }))]} value={operationCode} onValueChange={setOperationCode} />
          </Field>
          <Field label="Work date"><DateField value={workDate} onChange={setWorkDate} aria-label="Work date" /></Field>
          <Field label="Rejected quantity"><Input value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

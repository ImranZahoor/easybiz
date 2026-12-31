import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DialogFooter, Field, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type LineSplitOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { OrgUnitSelect, useOrgUnitNames } from '../org/OrgUnitSelect'
import { useLineSplits, useSetLineSplit } from './pieceworkAdmin'

const ALLOCATION = [
  { value: 'equal', label: 'Equal split' },
  { value: 'hours_weighted', label: 'Hours-weighted' },
]

/** Piecework → Line splits: how each line's (org unit's) collective piece pay is divided among its
 * members. Default equal when a line has no rule. Members come from the org unit (HR). */
export function LineSplits() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.rate.manage')

  const { data, isLoading, refetch } = useLineSplits()
  const set = useSetLineSplit()
  const splits = useMemo(() => data ?? [], [data])
  const orgUnitNames = useOrgUnitNames()

  const [open, setOpen] = useState(false)
  const [orgUnitId, setOrgUnitId] = useState('')
  const [allocation, setAllocation] = useState('equal')

  function openAdd() {
    setOrgUnitId(''); setAllocation('equal'); setOpen(true)
  }

  const canSubmit = orgUnitId.trim() !== ''

  async function submit() {
    if (!canSubmit) return
    try {
      await set.mutateAsync({ data: { org_unit_id: orgUnitId.trim(), allocation_method: allocation } })
    } catch (error) {
      handleMutationError(error, "Couldn't save line split")
      return
    }
    await refetch()
    toast.success('Line split saved')
    setOpen(false)
  }

  const columns = useMemo<DataGridColumn<LineSplitOut>[]>(() => [
    { id: 'org_unit_id', header: 'Line (org unit)', cell: (s) => orgUnitNames.get(s.org_unit_id) ?? s.org_unit_id },
    { id: 'allocation', header: 'Split rule', cell: (s) => (s.allocation_method === 'equal' ? 'Equal' : 'Hours-weighted') },
  ], [orgUnitNames])

  return (
    <PageLayout breadcrumb={['Piecework', 'Line splits']} title="Line splits" count={splits.length}>
      <DataGrid columns={columns} rows={splits} rowKey={(s) => s.id} loading={isLoading}
        actions={canManage ? <Button onClick={openAdd}>Set line split</Button> : undefined}
        pageSize={15} emptyLabel="No line splits yet (lines default to an equal split)" />

      <SidePanel open={open} onOpenChange={setOpen} title="Set line split"
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void submit()} primaryLoading={set.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Line (org unit)"><OrgUnitSelect value={orgUnitId} onValueChange={setOrgUnitId} /></Field>
          <Field label="Split rule">
            <Select aria-label="Split rule" options={ALLOCATION} value={allocation} onValueChange={setAllocation} />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

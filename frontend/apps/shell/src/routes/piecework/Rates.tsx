import { useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type RateOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useCreateRate, useRates, useUpdateRate } from './pieceworkAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; rate: RateOut } | null

/** Piecework → Piece rates: the effective-dated pay rate per production operation. A rate change as of
 * a date is a new row; editing corrects a version's amount. Operation identity lives in Production. */
export function Rates() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.rate.manage')

  const { data, isLoading, refetch } = useRates()
  const create = useCreateRate()
  const update = useUpdateRate()
  const rates = useMemo(() => data ?? [], [data])

  const [panel, setPanel] = useState<Panel>(null)
  const [code, setCode] = useState('')
  const [rate, setRate] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState<Date | null>(null)
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'

  function openAdd() {
    setCode(''); setRate(''); setEffectiveFrom(null); setCodeError(null); setPanel({ mode: 'add' })
  }
  function openEdit(r: RateOut) {
    setCode(r.operation_code); setRate(r.rate); setEffectiveFrom(new Date(r.effective_from)); setCodeError(null)
    setPanel({ mode: 'edit', rate: r })
  }

  const canSubmit = isEdit ? rate.trim() !== '' : code.trim() !== '' && rate.trim() !== '' && effectiveFrom !== null

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') await update.mutateAsync({ rateId: panel.rate.id, data: { rate: rate.trim() } })
      else await create.mutateAsync({ data: { operation_code: code.trim(), rate: rate.trim(), effective_from: dateToIso(effectiveFrom)! } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, isEdit ? "Couldn't update rate" : "Couldn't add rate")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Rate updated' : 'Rate added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<RateOut>[]>(() => [
    { id: 'operation_code', header: 'Operation', mono: true, filter: 'text', filterValue: (r) => r.operation_code, cell: (r) => <span className="font-semibold text-ink">{r.operation_code}</span> },
    { id: 'rate', header: 'Rate', align: 'right', mono: true, cell: (r) => r.rate },
    { id: 'effective_from', header: 'Effective from', cell: (r) => r.effective_from },
  ], [])

  return (
    <PageLayout breadcrumb={['Piecework', 'Piece rates']} title="Piece rates" count={rates.length}>
      <DataGrid columns={columns} rows={rates} rowKey={(r) => r.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined} searchPlaceholder="Filter by operation"
        actions={canManage ? <Button onClick={openAdd}>New rate</Button> : undefined}
        pageSize={12} emptyLabel="No rates yet" />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit rate — ${panel.rate.operation_code}` : 'New rate'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Operation code" help={isEdit ? 'Immutable' : 'the production operation this rate pays'} error={codeError ?? undefined}>
            <Input value={code} disabled={isEdit} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Rate per unit"><Input value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          {!isEdit && <Field label="Effective from"><DateField value={effectiveFrom} onChange={setEffectiveFrom} aria-label="Effective from" /></Field>}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

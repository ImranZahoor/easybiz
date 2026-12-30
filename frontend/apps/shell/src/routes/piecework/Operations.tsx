import { useMemo, useState } from 'react'
import {
  Button, Checkbox, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, SidePanel,
  StatusChip, useToast, type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type OperationOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useCreateOperation, useOperations, useUpdateOperation } from './pieceworkAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; op: OperationOut } | null

/** Piecework → Operations: the effective-dated piece-rate catalog. A new rate as of a date is a new
 * row (Add); editing changes name/rate/active of a version. Code is immutable (keyed in production). */
export function Operations() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('piecework.operation.manage')

  const { data, isLoading, refetch } = useOperations()
  const create = useCreateOperation()
  const update = useUpdateOperation()
  const operations = useMemo(() => data ?? [], [data])

  const [panel, setPanel] = useState<Panel>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [rate, setRate] = useState('')
  const [unit, setUnit] = useState('piece')
  const [piecesPerUnit, setPiecesPerUnit] = useState('1')
  const [effectiveFrom, setEffectiveFrom] = useState<Date | null>(null)
  const [isActive, setIsActive] = useState(true)
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'

  function openAdd() {
    setCode(''); setName(''); setRate(''); setUnit('piece'); setPiecesPerUnit('1'); setEffectiveFrom(null); setIsActive(true); setCodeError(null)
    setPanel({ mode: 'add' })
  }
  function openEdit(op: OperationOut) {
    setCode(op.code); setName(op.name); setRate(op.rate); setUnit(op.unit); setPiecesPerUnit(op.pieces_per_unit)
    setEffectiveFrom(new Date(op.effective_from)); setIsActive(op.is_active); setCodeError(null); setPanel({ mode: 'edit', op })
  }

  const canSubmit = isEdit
    ? name.trim() !== '' && rate.trim() !== ''
    : code.trim() !== '' && name.trim() !== '' && rate.trim() !== '' && effectiveFrom !== null

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ operationId: panel.op.id, data: { name: name.trim(), rate: rate.trim(), is_active: isActive, unit: unit.trim() || 'piece', pieces_per_unit: piecesPerUnit.trim() || '1' } })
      } else {
        await create.mutateAsync({ data: { code: code.trim(), name: name.trim(), rate: rate.trim(), effective_from: dateToIso(effectiveFrom)!, unit: unit.trim() || 'piece', pieces_per_unit: piecesPerUnit.trim() || '1' } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, isEdit ? "Couldn't update operation" : "Couldn't add operation")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Operation updated' : 'Operation added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<OperationOut>[]>(() => [
    { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (o) => o.code, cell: (o) => <span className="font-semibold text-ink">{o.code}</span> },
    { id: 'name', header: 'Name', filter: 'text', filterValue: (o) => o.name, cell: (o) => o.name },
    { id: 'rate', header: 'Rate', align: 'right', mono: true, cell: (o) => o.rate },
    { id: 'unit', header: 'Unit', cell: (o) => o.unit },
    { id: 'effective_from', header: 'Effective from', cell: (o) => o.effective_from },
    { id: 'status', header: 'Status', filter: 'select', filterValue: (o) => (o.is_active ? 'Active' : 'Inactive'), cell: (o) => <StatusChip status={o.is_active ? 'active' : 'inactive'} /> },
  ], [])

  return (
    <PageLayout breadcrumb={['Piecework', 'Operations']} title="Operations" count={operations.length}>
      <DataGrid columns={columns} rows={operations} rowKey={(o) => o.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined} searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>New operation</Button> : undefined}
        pageSize={12} emptyLabel="No operations yet" />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.op.code}` : 'New operation'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Code" help={isEdit ? 'Immutable — referenced by production' : 'e.g. stitch-collar'} error={codeError ?? undefined}>
            <Input value={code} disabled={isEdit} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Rate per unit"><Input value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label="Unit" help="e.g. piece, dozen, bundle"><Input value={unit} onChange={(e) => setUnit(e.target.value)} /></Field>
          <Field label="Pieces per unit" help="for reporting total pieces"><Input value={piecesPerUnit} onChange={(e) => setPiecesPerUnit(e.target.value)} /></Field>
          {!isEdit && <Field label="Effective from"><DateField value={effectiveFrom} onChange={setEffectiveFrom} aria-label="Effective from" /></Field>}
          {isEdit && <Checkbox label="Active" checked={isActive} onCheckedChange={(c) => setIsActive(c === true)} />}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

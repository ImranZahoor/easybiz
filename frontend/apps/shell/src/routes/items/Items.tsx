import { useMemo, useState } from 'react'
import {
  Button, Checkbox, DataGrid, DialogFooter, Field, Input, PageLayout, SidePanel,
  StatusChip, useToast, type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type ItemOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateItem, useItems, useUpdateItem } from './itemsAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; item: ItemOut } | null

/** Items: the shared product/service master (HS code, unit, tax category) used by tax, stock and POS. */
export function Items() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('core.item.manage')

  const { data, isLoading, refetch } = useItems()
  const create = useCreateItem()
  const update = useUpdateItem()
  const items = useMemo(() => data ?? [], [data])

  const [panel, setPanel] = useState<Panel>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('piece')
  const [hsCode, setHsCode] = useState('')
  const [taxCategory, setTaxCategory] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'

  function openAdd() {
    setCode(''); setName(''); setUnit('piece'); setHsCode(''); setTaxCategory(''); setIsActive(true)
    setCodeError(null); setPanel({ mode: 'add' })
  }
  function openEdit(item: ItemOut) {
    setCode(item.code); setName(item.name); setUnit(item.unit); setHsCode(item.hs_code)
    setTaxCategory(item.tax_category); setIsActive(item.is_active); setCodeError(null); setPanel({ mode: 'edit', item })
  }

  const canSubmit = isEdit ? name.trim() !== '' : code.trim() !== '' && name.trim() !== ''

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ itemId: panel.item.id, data: {
          name: name.trim(), unit: unit.trim() || 'piece', hs_code: hsCode.trim(),
          tax_category: taxCategory.trim(), is_active: isActive } })
      } else {
        await create.mutateAsync({ data: {
          code: code.trim(), name: name.trim(), unit: unit.trim() || 'piece', hs_code: hsCode.trim(),
          tax_category: taxCategory.trim() } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, isEdit ? "Couldn't update item" : "Couldn't add item")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Item updated' : 'Item added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<ItemOut>[]>(() => [
    { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (i) => i.code, cell: (i) => <span className="font-semibold text-ink">{i.code}</span> },
    { id: 'name', header: 'Name', filter: 'text', filterValue: (i) => i.name, cell: (i) => i.name },
    { id: 'unit', header: 'Unit', cell: (i) => i.unit },
    { id: 'hs_code', header: 'HS code', cell: (i) => i.hs_code || '—' },
    { id: 'tax_category', header: 'Tax category', cell: (i) => i.tax_category || '—' },
    { id: 'status', header: 'Status', filter: 'select', filterValue: (i) => (i.is_active ? 'Active' : 'Inactive'), cell: (i) => <StatusChip status={i.is_active ? 'active' : 'inactive'} /> },
  ], [])

  return (
    <PageLayout breadcrumb={['Masters', 'Items']} title="Items" count={items.length}>
      <DataGrid columns={columns} rows={items} rowKey={(i) => i.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined} searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>New item</Button> : undefined}
        pageSize={12} emptyLabel="No items yet" />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.item.code}` : 'New item'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Code" help={isEdit ? 'Immutable — referenced across modules' : 'e.g. SKU-100'} error={codeError ?? undefined}>
            <Input value={code} disabled={isEdit} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Unit" help="e.g. piece, dozen, kg"><Input value={unit} onChange={(e) => setUnit(e.target.value)} /></Field>
          <Field label="HS code" help="customs tariff code (optional)"><Input value={hsCode} onChange={(e) => setHsCode(e.target.value)} /></Field>
          <Field label="Tax category" help="maps to a tax rate (optional)"><Input value={taxCategory} onChange={(e) => setTaxCategory(e.target.value)} /></Field>
          {isEdit && <Checkbox label="Active" checked={isActive} onCheckedChange={(c) => setIsActive(c === true)} />}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

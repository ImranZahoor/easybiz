import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { type TaxRuleSetOut, type TaxSlabOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useActivateTaxRuleSet, useCreateTaxRuleSet, useTaxRuleSets, useUpdateTaxRuleSet } from './payrollAdmin'

type SlabRow = { lower: string; base_tax: string; rate: string }

const EMPTY_SET = {
  country: 'PK', tax_year_start: '', tax_year_end: '', surcharge_rate: '0',
  surcharge_threshold: '0', rounding: '1', note: '',
}

function label(rs: TaxRuleSetOut): string {
  return `${rs.country} ${rs.tax_year_start} → ${rs.tax_year_end}${rs.active ? ' (active)' : ''}`
}

export function TaxSlabs() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.tax.manage')

  const { data, isLoading, refetch } = useTaxRuleSets()
  const create = useCreateTaxRuleSet()
  const update = useUpdateTaxRuleSet()
  const activate = useActivateTaxRuleSet()
  const ruleSets = data ?? []

  const [selectedId, setSelectedId] = useState<string>('')
  const selected = ruleSets.find((r) => r.id === selectedId) ?? ruleSets[0]

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY_SET)
  const [slabs, setSlabs] = useState<SlabRow[]>([])

  function openNew() {
    setEditingId(null)
    setForm(EMPTY_SET)
    setSlabs([{ lower: '0', base_tax: '0', rate: '0' }])
    setOpen(true)
  }

  function openEdit(rs: TaxRuleSetOut) {
    setEditingId(rs.id)
    setForm({
      country: rs.country, tax_year_start: rs.tax_year_start, tax_year_end: rs.tax_year_end,
      surcharge_rate: rs.surcharge_rate, surcharge_threshold: rs.surcharge_threshold,
      rounding: rs.rounding, note: rs.note,
    })
    setSlabs(rs.slabs.map((s) => ({ lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0' })))
    setOpen(true)
  }

  async function save() {
    const body = {
      ...form,
      method: 'cumulative_averaging',
      periods_per_year: 12,
      slabs: slabs.map((s, order) => ({ lower: s.lower, base_tax: s.base_tax, rate: s.rate, order })),
    }
    try {
      if (editingId) await update.mutateAsync({ ruleSetId: editingId, data: body })
      else await create.mutateAsync({ data: body })
    } catch (error) {
      handleMutationError(error, "Couldn't save the tax year")
      return
    }
    await refetch()
    toast.success('Tax year saved')
    setOpen(false)
  }

  async function doActivate(rs: TaxRuleSetOut) {
    try {
      await activate.mutateAsync({ ruleSetId: rs.id })
    } catch (error) {
      handleMutationError(error, "Couldn't activate the tax year")
      return
    }
    await refetch()
    toast.success('Tax year activated')
  }

  const columns = useMemo<DataGridColumn<TaxSlabOut>[]>(
    () => [
      { id: 'lower', header: 'Income over', align: 'right', mono: true, cell: (s) => s.lower },
      { id: 'base', header: 'Base tax', align: 'right', mono: true, cell: (s) => s.base_tax ?? '0' },
      { id: 'rate', header: 'Rate on excess', align: 'right', mono: true, cell: (s) => `${(Number(s.rate ?? 0) * 100).toFixed(2)}%` },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Tax slabs']} title="Tax slabs">
      {selected && selected.note.toLowerCase().includes('provisional') && (
        <Alert variant="warn" title="Provisional rates" className="mb-4">
          These figures are unverified. Confirm the slab values against your accountant's signed payslips before running real payroll.
        </Alert>
      )}
      <DataGrid
        columns={columns}
        rows={selected?.slabs ?? []}
        rowKey={(s) => s.id}
        loading={isLoading}
        filters={(
          <Field label="Tax year">
            <Select
              options={ruleSets.map((r) => ({ value: r.id, label: label(r) }))}
              value={selected?.id ?? ''}
              onValueChange={setSelectedId}
              placeholder="Select a tax year"
            />
          </Field>
        )}
        actions={canManage ? (
          <div className="flex gap-2">
            {selected && !selected.active && <Button variant="secondary" onClick={() => void doActivate(selected)}>Activate</Button>}
            {selected && <Button variant="secondary" onClick={() => openEdit(selected)}>Edit</Button>}
            <Button onClick={openNew}>Add tax year</Button>
          </div>
        ) : undefined}
        emptyLabel="No tax years configured"
      />

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title={editingId ? 'Edit tax year' : 'Add tax year'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void save()} primaryLoading={create.isPending || update.isPending} />}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country"><Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
            <Field label="Rounding"><Input value={form.rounding} onChange={(e) => setForm({ ...form, rounding: e.target.value })} /></Field>
            <Field label="Year start"><Input type="date" value={form.tax_year_start} onChange={(e) => setForm({ ...form, tax_year_start: e.target.value })} /></Field>
            <Field label="Year end"><Input type="date" value={form.tax_year_end} onChange={(e) => setForm({ ...form, tax_year_end: e.target.value })} /></Field>
            <Field label="Surcharge rate"><Input value={form.surcharge_rate} onChange={(e) => setForm({ ...form, surcharge_rate: e.target.value })} /></Field>
            <Field label="Surcharge over"><Input value={form.surcharge_threshold} onChange={(e) => setForm({ ...form, surcharge_threshold: e.target.value })} /></Field>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-small font-semibold text-ink">Slabs (annual)</span>
              <Button size="sm" variant="secondary" onClick={() => setSlabs([...slabs, { lower: '0', base_tax: '0', rate: '0' }])}>Add slab</Button>
            </div>
            {slabs.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
                <Input placeholder="Income over" value={s.lower} onChange={(e) => setSlabs(slabs.map((r, j) => (j === i ? { ...r, lower: e.target.value } : r)))} />
                <Input placeholder="Base tax" value={s.base_tax} onChange={(e) => setSlabs(slabs.map((r, j) => (j === i ? { ...r, base_tax: e.target.value } : r)))} />
                <Input placeholder="Rate (0.11)" value={s.rate} onChange={(e) => setSlabs(slabs.map((r, j) => (j === i ? { ...r, rate: e.target.value } : r)))} />
                <Button size="sm" variant="danger-outline" onClick={() => setSlabs(slabs.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

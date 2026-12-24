import { useMemo, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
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

function pct(v: string | undefined): string {
  return `${(Number(v ?? 0) * 100).toFixed(2)}%`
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

  // --- master: tax years ---
  const yearColumns = useMemo<DataGridColumn<TaxRuleSetOut>[]>(
    () => [
      { id: 'country', header: 'Country', cell: (r) => <span className="font-semibold text-ink">{r.country}</span> },
      { id: 'period', header: 'Tax year', mono: true, cell: (r) => `${r.tax_year_start} → ${r.tax_year_end}` },
      { id: 'active', header: 'Status', cell: (r) => <Badge variant={r.active ? 'success' : 'neutral'}>{r.active ? 'active' : 'inactive'}</Badge> },
      { id: 'slabs', header: 'Slabs', align: 'right', cell: (r) => r.slabs.length },
      {
        id: 'actions', header: '', align: 'right',
        cell: (r) => (canManage ? (
          <div className="flex justify-end gap-2">
            {!r.active && <Button size="sm" variant="secondary" onClick={() => void doActivate(r)}>Activate</Button>}
            <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>Edit</Button>
          </div>
        ) : null),
      },
    ],
    [canManage],
  )

  // --- detail: the selected year's slabs ---
  const slabColumns = useMemo<DataGridColumn<TaxSlabOut>[]>(
    () => [
      { id: 'lower', header: 'Annual income over', align: 'right', mono: true, cell: (s) => s.lower },
      { id: 'base', header: 'Base tax at this bound', align: 'right', mono: true, cell: (s) => s.base_tax ?? '0' },
      { id: 'rate', header: 'Rate on income above', align: 'right', mono: true, cell: (s) => pct(s.rate) },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Tax slabs']} title="Tax slabs">
      <div className="flex flex-col gap-6">
        <DataGrid
          columns={yearColumns}
          rows={ruleSets}
          rowKey={(r) => r.id}
          loading={isLoading}
          onRowClick={(r) => setSelectedId(r.id)}
          activeRowKey={selected?.id}
          actions={canManage ? <Button onClick={openNew}>Add tax year</Button> : undefined}
          emptyLabel="No tax years configured"
        />

        {selected && (
          <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-body font-semibold text-ink">
                {selected.country} {selected.tax_year_start} → {selected.tax_year_end} — slabs
              </h2>
              <span className="text-small text-ink-soft">
                Tax = base + rate × (annual taxable income − the band's lower bound). Surcharge {pct(selected.surcharge_rate)} over {selected.surcharge_threshold}.
              </span>
            </div>
            {selected.note.toLowerCase().includes('provisional') && (
              <Alert variant="warn" title="Provisional rates">
                These figures are unverified. Confirm them against your accountant's signed payslips before running real payroll.
              </Alert>
            )}
            <DataGrid
              columns={slabColumns}
              rows={selected.slabs}
              rowKey={(s) => s.id}
              pageSize={20}
              emptyLabel="No slabs in this year"
            />
          </section>
        )}
      </div>

      <SlabEditor
        open={open}
        onOpenChange={setOpen}
        editing={editingId !== null}
        form={form}
        setForm={setForm}
        slabs={slabs}
        setSlabs={setSlabs}
        onSave={() => void save()}
        saving={create.isPending || update.isPending}
      />
    </PageLayout>
  )
}

function SlabEditor({
  open, onOpenChange, editing, form, setForm, slabs, setSlabs, onSave, saving,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: boolean
  form: typeof EMPTY_SET
  setForm: (v: typeof EMPTY_SET) => void
  slabs: SlabRow[]
  setSlabs: (v: SlabRow[]) => void
  onSave: () => void
  saving: boolean
}) {
  const setRow = (i: number, key: keyof SlabRow, value: string) =>
    setSlabs(slabs.map((r, j) => (j === i ? { ...r, [key]: value } : r)))

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? 'Edit tax year' : 'Add tax year'}
      footer={<DialogFooter primaryLabel="Save" onCancel={() => onOpenChange(false)} onPrimary={onSave} primaryLoading={saving} />}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Country"><Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
          <Field label="Rounding step"><Input value={form.rounding} onChange={(e) => setForm({ ...form, rounding: e.target.value })} /></Field>
          <Field label="Tax year start"><Input type="date" value={form.tax_year_start} onChange={(e) => setForm({ ...form, tax_year_start: e.target.value })} /></Field>
          <Field label="Tax year end"><Input type="date" value={form.tax_year_end} onChange={(e) => setForm({ ...form, tax_year_end: e.target.value })} /></Field>
          <Field label="Surcharge rate" help="e.g. 0.09 for 9%"><Input value={form.surcharge_rate} onChange={(e) => setForm({ ...form, surcharge_rate: e.target.value })} /></Field>
          <Field label="Surcharge over (annual)" help="0 = no surcharge"><Input value={form.surcharge_threshold} onChange={(e) => setForm({ ...form, surcharge_threshold: e.target.value })} /></Field>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-small font-semibold text-ink">Slabs (lowest band first)</span>
            <Button size="sm" variant="secondary" onClick={() => setSlabs([...slabs, { lower: '0', base_tax: '0', rate: '0' }])}>Add slab</Button>
          </div>
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-small text-ink-soft">
            <span>Annual income over</span>
            <span>Base tax at bound</span>
            <span>Rate on excess</span>
            <span />
          </div>
          {slabs.map((s, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
              <Input value={s.lower} onChange={(e) => setRow(i, 'lower', e.target.value)} />
              <Input value={s.base_tax} onChange={(e) => setRow(i, 'base_tax', e.target.value)} />
              <Input value={s.rate} onChange={(e) => setRow(i, 'rate', e.target.value)} />
              <Button size="sm" variant="danger-outline" onClick={() => setSlabs(slabs.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
        </div>
      </div>
    </SidePanel>
  )
}

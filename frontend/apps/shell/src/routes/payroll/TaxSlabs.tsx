import { useMemo, useState } from 'react'
import {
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

type YearForm = {
  country: string; tax_year_start: string; tax_year_end: string
  surcharge_rate: string; surcharge_threshold: string; rounding: string; note: string
}
type SlabForm = { lower: string; base_tax: string; rate: string }

const EMPTY_YEAR: YearForm = {
  country: 'PK', tax_year_start: '', tax_year_end: '', surcharge_rate: '0',
  surcharge_threshold: '0', rounding: '1', note: '',
}
const EMPTY_SLAB: SlabForm = { lower: '0', base_tax: '0', rate: '0' }

function pct(v: string | undefined): string {
  return `${(Number(v ?? 0) * 100).toFixed(2)}%`
}

function yearFields(y: YearForm) {
  return { ...y, method: 'cumulative_averaging', periods_per_year: 12 }
}
function slabsOf(rs: TaxRuleSetOut): SlabForm[] {
  return rs.slabs.map((s) => ({ lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0' }))
}
function yearOf(rs: TaxRuleSetOut): YearForm {
  return {
    country: rs.country, tax_year_start: rs.tax_year_start, tax_year_end: rs.tax_year_end,
    surcharge_rate: rs.surcharge_rate, surcharge_threshold: rs.surcharge_threshold,
    rounding: rs.rounding, note: rs.note,
  }
}
function numbered(slabs: SlabForm[]) {
  return slabs.map((s, order) => ({ ...s, order }))
}

function nonNegative(v: string): boolean {
  return v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0
}

export function slabErrors(f: SlabForm) {
  const e: Partial<Record<keyof SlabForm, string>> = {}
  if (!nonNegative(f.lower)) e.lower = 'Enter a number 0 or more'
  if (!nonNegative(f.base_tax)) e.base_tax = 'Enter a number 0 or more'
  if (!nonNegative(f.rate) || Number(f.rate) > 1) e.rate = 'Enter a fraction between 0 and 1 (e.g. 0.11)'
  return e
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

  const [yearOpen, setYearOpen] = useState(false)
  const [yearEditingId, setYearEditingId] = useState<string | null>(null)
  const [yearForm, setYearForm] = useState<YearForm>(EMPTY_YEAR)

  const [slabOpen, setSlabOpen] = useState(false)
  const [slabEditId, setSlabEditId] = useState<string | null>(null)  // slab id being edited; null = adding
  const [slabForm, setSlabForm] = useState<SlabForm>(EMPTY_SLAB)

  function openNewYear() {
    setYearEditingId(null)
    setYearForm(EMPTY_YEAR)
    setYearOpen(true)
  }
  function openEditYear(rs: TaxRuleSetOut) {
    setYearEditingId(rs.id)
    setYearForm(yearOf(rs))
    setYearOpen(true)
  }
  function openAddSlab() {
    setSlabEditId(null)
    setSlabForm(EMPTY_SLAB)
    setSlabOpen(true)
  }
  function openEditSlab(s: TaxSlabOut) {
    setSlabEditId(s.id)
    setSlabForm({ lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0' })
    setSlabOpen(true)
  }

  async function saveYear() {
    try {
      if (yearEditingId) {
        const rs = ruleSets.find((r) => r.id === yearEditingId)
        await update.mutateAsync({ ruleSetId: yearEditingId, data: { ...yearFields(yearForm), slabs: rs ? numbered(slabsOf(rs)) : [] } })
      } else {
        await create.mutateAsync({ data: { ...yearFields(yearForm), slabs: [] } })
      }
    } catch (error) {
      handleMutationError(error, "Couldn't save the tax year")
      return
    }
    await refetch()
    toast.success('Tax year saved')
    setYearOpen(false)
  }

  async function persistSlabs(next: SlabForm[]) {
    if (!selected) return
    await update.mutateAsync({ ruleSetId: selected.id, data: { ...yearFields(yearOf(selected)), slabs: numbered(next) } })
    await refetch()
  }

  async function saveSlab(addAnother: boolean) {
    if (!selected) return
    const next: SlabForm[] = slabEditId
      ? selected.slabs.map((s) => (s.id === slabEditId ? slabForm : { lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0' }))
      : [...slabsOf(selected), slabForm]
    try {
      await persistSlabs(next)
    } catch (error) {
      handleMutationError(error, "Couldn't save the slab")
      return
    }
    toast.success('Slab saved')
    if (addAnother) {
      setSlabForm(EMPTY_SLAB)
      setSlabEditId(null)
    } else {
      setSlabOpen(false)
    }
  }

  async function removeSlab(s: TaxSlabOut) {
    if (!selected) return
    const next = selected.slabs.filter((x) => x.id !== s.id).map((x) => ({ lower: x.lower, base_tax: x.base_tax ?? '0', rate: x.rate ?? '0' }))
    try {
      await persistSlabs(next)
    } catch (error) {
      handleMutationError(error, "Couldn't remove the slab")
      return
    }
    toast.success('Slab removed')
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
            <Button size="sm" variant="secondary" onClick={() => openEditYear(r)}>Edit year</Button>
          </div>
        ) : null),
      },
    ],
    [canManage],
  )

  const slabColumns = useMemo<DataGridColumn<TaxSlabOut>[]>(
    () => [
      { id: 'lower', header: 'Annual income over', align: 'right', mono: true, cell: (s) => s.lower },
      { id: 'base', header: 'Base tax at this bound', align: 'right', mono: true, cell: (s) => s.base_tax ?? '0' },
      { id: 'rate', header: 'Rate on income above', align: 'right', mono: true, cell: (s) => pct(s.rate) },
      {
        id: 'actions', header: '', align: 'right',
        cell: (s) => (canManage ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => openEditSlab(s)}>Edit</Button>
            <Button size="sm" variant="danger-outline" onClick={() => void removeSlab(s)}>Remove</Button>
          </div>
        ) : null),
      },
    ],
    [canManage, selected],
  )

  const slabErr = slabErrors(slabForm)
  const slabValid = Object.keys(slabErr).length === 0
  const yearValid = yearForm.tax_year_start !== '' && yearForm.tax_year_end !== ''
    && yearForm.tax_year_start < yearForm.tax_year_end

  const slabFooter = (
    <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
      <Button variant="secondary" onClick={() => setSlabOpen(false)}>Cancel</Button>
      {slabEditId === null && (
        <Button variant="secondary" loading={update.isPending} disabled={!slabValid} onClick={() => void saveSlab(true)}>Save and add new</Button>
      )}
      <Button variant="primary" loading={update.isPending} disabled={!slabValid} onClick={() => void saveSlab(false)}>Save</Button>
    </div>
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
          actions={canManage ? <Button onClick={openNewYear}>Add tax year</Button> : undefined}
          emptyLabel="No tax years configured"
        />

        {selected && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-body font-semibold text-ink">
                {selected.country} {selected.tax_year_start} → {selected.tax_year_end} — slabs
              </h2>
              {canManage && <Button variant="secondary" onClick={openAddSlab}>Add slab</Button>}
            </div>
            <DataGrid
              columns={slabColumns}
              rows={selected.slabs}
              rowKey={(s) => s.id}
              pageSize={20}
              emptyLabel="No slabs yet — use Add slab"
            />
          </section>
        )}
      </div>

      <SidePanel
        open={yearOpen}
        onOpenChange={setYearOpen}
        title={yearEditingId ? 'Edit tax year' : 'Add tax year'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setYearOpen(false)} onPrimary={() => void saveYear()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!yearValid} />}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Country"><Input value={yearForm.country} onChange={(e) => setYearForm({ ...yearForm, country: e.target.value })} /></Field>
          <Field label="Rounding step"><Input value={yearForm.rounding} onChange={(e) => setYearForm({ ...yearForm, rounding: e.target.value })} /></Field>
          <Field label="Tax year start"><Input type="date" value={yearForm.tax_year_start} onChange={(e) => setYearForm({ ...yearForm, tax_year_start: e.target.value })} /></Field>
          <Field label="Tax year end"><Input type="date" value={yearForm.tax_year_end} onChange={(e) => setYearForm({ ...yearForm, tax_year_end: e.target.value })} /></Field>
          <Field label="Surcharge rate" help="e.g. 0.09 for 9%"><Input value={yearForm.surcharge_rate} onChange={(e) => setYearForm({ ...yearForm, surcharge_rate: e.target.value })} /></Field>
          <Field label="Surcharge over (annual)" help="0 = no surcharge"><Input value={yearForm.surcharge_threshold} onChange={(e) => setYearForm({ ...yearForm, surcharge_threshold: e.target.value })} /></Field>
        </div>
      </SidePanel>

      <SidePanel
        open={slabOpen}
        onOpenChange={setSlabOpen}
        title={slabEditId ? 'Edit slab' : 'Add slab'}
        footer={slabFooter}
      >
        <div className="flex flex-col gap-4">
          <Field label="Annual income over" help="the band's lower bound" error={slabErr.lower}><Input value={slabForm.lower} onChange={(e) => setSlabForm({ ...slabForm, lower: e.target.value })} /></Field>
          <Field label="Base tax at this bound" error={slabErr.base_tax}><Input value={slabForm.base_tax} onChange={(e) => setSlabForm({ ...slabForm, base_tax: e.target.value })} /></Field>
          <Field label="Rate on income above" help="e.g. 0.11 for 11%" error={slabErr.rate}><Input value={slabForm.rate} onChange={(e) => setSlabForm({ ...slabForm, rate: e.target.value })} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

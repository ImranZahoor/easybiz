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

type YearForm = {
  country: string; tax_year_start: string; tax_year_end: string
  surcharge_rate: string; surcharge_threshold: string; rounding: string; note: string
}
type SlabRow = { lower: string; base_tax: string; rate: string }

const EMPTY_YEAR: YearForm = {
  country: 'PK', tax_year_start: '', tax_year_end: '', surcharge_rate: '0',
  surcharge_threshold: '0', rounding: '1', note: '',
}

function pct(v: string | undefined): string {
  return `${(Number(v ?? 0) * 100).toFixed(2)}%`
}

// Both forms send the whole rule set; each form edits its own fields and preserves the rest.
function yearFields(y: YearForm) {
  return { ...y, method: 'cumulative_averaging', periods_per_year: 12 }
}
function slabsOf(rs: TaxRuleSetOut) {
  return rs.slabs.map((s, order) => ({ lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0', order }))
}
function yearOf(rs: TaxRuleSetOut): YearForm {
  return {
    country: rs.country, tax_year_start: rs.tax_year_start, tax_year_end: rs.tax_year_end,
    surcharge_rate: rs.surcharge_rate, surcharge_threshold: rs.surcharge_threshold,
    rounding: rs.rounding, note: rs.note,
  }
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
  const [slabRows, setSlabRows] = useState<SlabRow[]>([])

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
  function openSlabs(rs: TaxRuleSetOut) {
    setSlabRows(rs.slabs.map((s) => ({ lower: s.lower, base_tax: s.base_tax ?? '0', rate: s.rate ?? '0' })))
    setSlabOpen(true)
  }

  async function saveYear() {
    try {
      if (yearEditingId) {
        const rs = ruleSets.find((r) => r.id === yearEditingId)
        await update.mutateAsync({ ruleSetId: yearEditingId, data: { ...yearFields(yearForm), slabs: rs ? slabsOf(rs) : [] } })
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

  async function saveSlabs() {
    if (!selected) return
    const body = {
      ...yearFields(yearOf(selected)),
      slabs: slabRows.map((s, order) => ({ lower: s.lower, base_tax: s.base_tax, rate: s.rate, order })),
    }
    try {
      await update.mutateAsync({ ruleSetId: selected.id, data: body })
    } catch (error) {
      handleMutationError(error, "Couldn't save the slabs")
      return
    }
    await refetch()
    toast.success('Slabs saved')
    setSlabOpen(false)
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
          actions={canManage ? <Button onClick={openNewYear}>Add tax year</Button> : undefined}
          emptyLabel="No tax years configured"
        />

        {selected && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <h2 className="text-body font-semibold text-ink">
                  {selected.country} {selected.tax_year_start} → {selected.tax_year_end} — slabs
                </h2>
                <span className="text-small text-ink-soft">
                  Tax = base + rate × (annual taxable income − the band's lower bound). Surcharge {pct(selected.surcharge_rate)} over {selected.surcharge_threshold}.
                </span>
              </div>
              {canManage && <Button variant="secondary" onClick={() => openSlabs(selected)}>Edit slabs</Button>}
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
              emptyLabel="No slabs yet — use Edit slabs to add them"
            />
          </section>
        )}
      </div>

      <SidePanel
        open={yearOpen}
        onOpenChange={setYearOpen}
        title={yearEditingId ? 'Edit tax year' : 'Add tax year'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setYearOpen(false)} onPrimary={() => void saveYear()} primaryLoading={create.isPending || update.isPending} />}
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
        title={selected ? `Slabs — ${selected.country} ${selected.tax_year_start} → ${selected.tax_year_end}` : 'Slabs'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setSlabOpen(false)} onPrimary={() => void saveSlabs()} primaryLoading={update.isPending} />}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-small font-semibold text-ink">Slabs (lowest band first)</span>
            <Button size="sm" variant="secondary" onClick={() => setSlabRows([...slabRows, { lower: '0', base_tax: '0', rate: '0' }])}>Add slab</Button>
          </div>
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-small text-ink-soft">
            <span>Annual income over</span>
            <span>Base tax at bound</span>
            <span>Rate on excess</span>
            <span />
          </div>
          {slabRows.map((s, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
              <Input value={s.lower} onChange={(e) => setSlabRows(slabRows.map((r, j) => (j === i ? { ...r, lower: e.target.value } : r)))} />
              <Input value={s.base_tax} onChange={(e) => setSlabRows(slabRows.map((r, j) => (j === i ? { ...r, base_tax: e.target.value } : r)))} />
              <Input value={s.rate} onChange={(e) => setSlabRows(slabRows.map((r, j) => (j === i ? { ...r, rate: e.target.value } : r)))} />
              <Button size="sm" variant="danger-outline" onClick={() => setSlabRows(slabRows.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

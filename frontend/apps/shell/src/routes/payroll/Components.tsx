import { useMemo, useState } from 'react'
import {
  Button,
  Checkbox,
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
import { ApiError, type ComponentOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { FormulaField } from './FormulaField'
import { useCreateComponent, usePayComponents, useUpdateComponent } from './payrollAdmin'

const KINDS = ['earning', 'deduction', 'employer_contribution', 'benefit_in_kind', 'memo']
const METHODS = ['fixed', 'percent', 'formula', 'quantity_rate', 'entered']
const PAY_VARIABLES = ['basic', 'divisor_days', 'hours_per_day', 'days_in_service', 'grade', 'worker_type', 'work_province', 'status']

type PanelState = { mode: 'add' } | { mode: 'edit'; component: ComponentOut } | null

interface ComponentForm {
  code: string
  name: string
  kind: string
  method: string
  amount: string
  percent: string
  of: string
  formula: string
  rate: string
  quantity_input: string
  input: string
  prorated: boolean
  taxable: boolean
  shown_on_payslip: boolean
  deferrable: boolean
  deferral_priority: string
  effective_from: string
}

const EMPTY: ComponentForm = {
  code: '', name: '', kind: 'earning', method: 'fixed', amount: '', percent: '', of: '', formula: '',
  rate: '', quantity_input: '', input: '', prorated: false, taxable: false, shown_on_payslip: true,
  deferrable: false, deferral_priority: '100',
  effective_from: new Date().toISOString().slice(0, 10),
}

function buildConfig(form: ComponentForm): Record<string, unknown> {
  switch (form.method) {
    case 'fixed':
      return { amount: form.amount }
    case 'percent':
      return { percent: form.percent, of: form.of.split(',').map((c) => c.trim()).filter(Boolean) }
    case 'formula':
      return { formula: form.formula }
    case 'quantity_rate':
      return { rate: form.rate, quantity_input: form.quantity_input }
    case 'entered':
      return { input: form.input }
    default:
      return {}
  }
}

function formFromComponent(c: ComponentOut): ComponentForm {
  const config = (c.config ?? {}) as Record<string, string | string[]>
  return {
    code: c.code, name: c.name, kind: c.kind, method: c.method,
    amount: String(config.amount ?? ''), percent: String(config.percent ?? ''),
    of: Array.isArray(config.of) ? config.of.join(', ') : '',
    formula: String(config.formula ?? ''), rate: String(config.rate ?? ''),
    quantity_input: String(config.quantity_input ?? ''), input: String(config.input ?? ''),
    prorated: c.prorated, taxable: c.taxable, shown_on_payslip: c.shown_on_payslip,
    deferrable: c.deferrable, deferral_priority: String(c.deferral_priority),
    effective_from: c.effective_from,
  }
}

export function Components() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.component.manage')

  const { data, isLoading, refetch } = usePayComponents()
  const createComponent = useCreateComponent()
  const updateComponent = useUpdateComponent()
  const components = data ?? []

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<ComponentForm>(EMPTY)
  const [codeError, setCodeError] = useState<string | null>(null)

  function setField<K extends keyof ComponentForm>(key: K, value: ComponentForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isEdit = panel?.mode === 'edit'
  const pending = createComponent.isPending || updateComponent.isPending
  const canSubmit = form.code.trim().length > 0 && form.name.trim().length > 0

  async function handleSubmit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    const body = {
      code: form.code.trim(), name: form.name.trim(), kind: form.kind, method: form.method,
      config: buildConfig(form), prorated: form.prorated, taxable: form.taxable,
      shown_on_payslip: form.shown_on_payslip, effective_from: form.effective_from,
      deferrable: form.kind === 'deduction' && form.deferrable,
      deferral_priority: Number(form.deferral_priority) || 100,
    }
    try {
      if (panel.mode === 'edit') {
        await updateComponent.mutateAsync({ componentId: panel.component.id, data: body })
      } else {
        await createComponent.mutateAsync({ data: body })
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 422)) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update component" : "Couldn't add component")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Component updated' : 'Component added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<ComponentOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (c) => c.code, cell: (c) => c.code },
      { id: 'name', header: 'Name', filter: 'text', filterValue: (c) => c.name, cell: (c) => <span className="font-semibold text-ink">{c.name}</span> },
      { id: 'kind', header: 'Kind', filter: 'select', filterValue: (c) => c.kind, cell: (c) => c.kind },
      { id: 'method', header: 'Method', filter: 'select', filterValue: (c) => c.method, cell: (c) => c.method },
    ],
    [],
  )

  const variables = useMemo(
    () => [...PAY_VARIABLES, ...components.map((c) => c.code).filter((code) => code !== form.code)],
    [components, form.code],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Pay components']} title="Pay components" count={components.length}>
      <DataGrid
        columns={columns}
        rows={components}
        rowKey={(c) => c.id}
        loading={isLoading}
        onRowClick={(c) => { setForm(formFromComponent(c)); setCodeError(null); setPanel({ mode: 'edit', component: c }) }}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setCodeError(null); setPanel({ mode: 'add' }) }}>New component</Button> : undefined}
        pageSize={12}
        emptyLabel="No pay components yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        eyebrow={isEdit ? `Component · ${panel.component.code}` : undefined}
        title={isEdit ? `Edit ${panel.component.name}` : 'New component'}
        onConfirm={() => void handleSubmit()}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void handleSubmit()} primaryLoading={pending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" error={codeError ?? undefined}>
              <Input value={form.code} onChange={(e) => setField('code', e.target.value)} />
            </Field>
            <Field label="Effective from">
              <Input type="date" value={form.effective_from} onChange={(e) => setField('effective_from', e.target.value)} />
            </Field>
          </div>
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setField('name', e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kind">
              <Select options={KINDS.map((k) => ({ value: k, label: k }))} value={form.kind} onValueChange={(v) => setField('kind', v)} />
            </Field>
            <Field label="Method">
              <Select options={METHODS.map((m) => ({ value: m, label: m }))} value={form.method} onValueChange={(v) => setField('method', v)} />
            </Field>
          </div>

          {form.method === 'fixed' && (
            <Field label="Amount"><Input value={form.amount} onChange={(e) => setField('amount', e.target.value)} /></Field>
          )}
          {form.method === 'percent' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Percent"><Input value={form.percent} onChange={(e) => setField('percent', e.target.value)} /></Field>
              <Field label="Of (codes, comma-separated)"><Input value={form.of} onChange={(e) => setField('of', e.target.value)} /></Field>
            </div>
          )}
          {form.method === 'formula' && (
            <FormulaField code={form.code} value={form.formula} onChange={(v) => setField('formula', v)} variables={variables} />
          )}
          {form.method === 'quantity_rate' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Rate"><Input value={form.rate} onChange={(e) => setField('rate', e.target.value)} /></Field>
              <Field label="Quantity input code"><Input value={form.quantity_input} onChange={(e) => setField('quantity_input', e.target.value)} /></Field>
            </div>
          )}
          {form.method === 'entered' && (
            <Field label="Input code"><Input value={form.input} onChange={(e) => setField('input', e.target.value)} /></Field>
          )}

          <div className="flex flex-col gap-2">
            <Checkbox label="Prorated for partial periods" checked={form.prorated} onCheckedChange={(c) => setField('prorated', c === true)} />
            <Checkbox label="Taxable" checked={form.taxable} onCheckedChange={(c) => setField('taxable', c === true)} />
            <Checkbox label="Shown on payslip" checked={form.shown_on_payslip} onCheckedChange={(c) => setField('shown_on_payslip', c === true)} />
            {form.kind === 'deduction' && (
              <Checkbox label="Deferrable under the minimum-net floor" checked={form.deferrable} onCheckedChange={(c) => setField('deferrable', c === true)} />
            )}
          </div>
          {form.kind === 'deduction' && form.deferrable && (
            <Field label="Defer priority" help="higher defers first when pay is tight (loan ≈ 9000)">
              <Input value={form.deferral_priority} onChange={(e) => setField('deferral_priority', e.target.value)} />
            </Field>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

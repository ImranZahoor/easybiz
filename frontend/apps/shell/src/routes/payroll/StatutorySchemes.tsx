import { useMemo, useState } from 'react'
import {
  Badge,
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
import { type StatutorySchemeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  useCreateStatutoryScheme,
  useDeleteStatutoryScheme,
  useStatutorySchemes,
  useUpdateStatutoryScheme,
} from './payrollAdmin'

const BASE_OPTIONS = [
  { value: 'minimum_wage', label: 'Minimum wage' },
  { value: 'basic', label: 'Basic salary' },
  { value: 'gross', label: 'Gross' },
  { value: 'taxable', label: 'Taxable earnings' },
  { value: 'fixed', label: 'Fixed amount' },
]
const STATUS_OPTIONS = [{ value: 'true', label: 'Enabled' }, { value: 'false', label: 'Disabled' }]

type SchemeForm = {
  code: string; name: string; enabled: string; base: string; base_amount: string
  employee_rate: string; employer_rate: string; employee_ceiling: string; employer_ceiling: string
  effective_from: string; effective_to: string
}
const EMPTY: SchemeForm = {
  code: '', name: '', enabled: 'true', base: 'basic', base_amount: '0',
  employee_rate: '0', employer_rate: '0', employee_ceiling: '', employer_ceiling: '',
  effective_from: '', effective_to: '',
}

function nonNeg(v: string): boolean {
  return v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0
}
function rateBad(v: string): boolean {
  return !nonNeg(v) || Number(v) > 1
}

export function schemeErrors(f: SchemeForm) {
  const e: Partial<Record<keyof SchemeForm, string>> = {}
  if (f.code.trim() === '') e.code = 'Required'
  if (f.effective_from === '') e.effective_from = 'Required'
  if (rateBad(f.employee_rate)) e.employee_rate = 'Fraction 0–1 (e.g. 0.01)'
  if (rateBad(f.employer_rate)) e.employer_rate = 'Fraction 0–1 (e.g. 0.05)'
  if ((f.base === 'minimum_wage' || f.base === 'fixed') && !nonNeg(f.base_amount)) e.base_amount = 'Number 0 or more'
  if (f.employee_ceiling !== '' && !nonNeg(f.employee_ceiling)) e.employee_ceiling = 'Number 0 or more'
  if (f.employer_ceiling !== '' && !nonNeg(f.employer_ceiling)) e.employer_ceiling = 'Number 0 or more'
  return e
}

function formOf(s: StatutorySchemeOut): SchemeForm {
  return {
    code: s.code, name: s.name, enabled: s.enabled ? 'true' : 'false', base: s.base ?? 'basic',
    base_amount: s.base_amount ?? '0', employee_rate: s.employee_rate ?? '0', employer_rate: s.employer_rate ?? '0',
    employee_ceiling: s.employee_ceiling ?? '', employer_ceiling: s.employer_ceiling ?? '',
    effective_from: s.effective_from, effective_to: s.effective_to ?? '',
  }
}

export function StatutorySchemes() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.tax.manage')

  const { data, isLoading, refetch } = useStatutorySchemes()
  const create = useCreateStatutoryScheme()
  const update = useUpdateStatutoryScheme()
  const remove = useDeleteStatutoryScheme()
  const schemes = data ?? []

  // group versions by code (backend returns them sorted code, newest effective first)
  const byCode = useMemo(() => {
    const m = new Map<string, StatutorySchemeOut[]>()
    for (const s of schemes) {
      const list = m.get(s.code)
      if (list) list.push(s)
      else m.set(s.code, [s])
    }
    return m
  }, [schemes])
  const latest = useMemo(() => [...byCode.values()].flatMap((v) => (v[0] ? [v[0]] : [])), [byCode])

  const [selectedCode, setSelectedCode] = useState<string>('')
  const selected = byCode.has(selectedCode) ? selectedCode : latest[0]?.code
  const versions = selected ? byCode.get(selected) ?? [] : []

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [lockCode, setLockCode] = useState(false)
  const [form, setForm] = useState<SchemeForm>(EMPTY)

  function openNewScheme() {
    setEditingId(null)
    setLockCode(false)
    setForm(EMPTY)
    setOpen(true)
  }
  function openNewVersion() {
    setEditingId(null)
    setLockCode(true)
    const base = versions[0] ? formOf(versions[0]) : EMPTY
    setForm({ ...base, effective_from: '', effective_to: '' })
    setOpen(true)
  }
  function openEdit(s: StatutorySchemeOut) {
    setEditingId(s.id)
    setLockCode(true)
    setForm(formOf(s))
    setOpen(true)
  }

  const errors = schemeErrors(form)
  const valid = Object.keys(errors).length === 0

  async function save() {
    const body = {
      code: form.code, name: form.name || form.code.toUpperCase(), enabled: form.enabled === 'true', base: form.base,
      base_amount: form.base_amount, employee_rate: form.employee_rate, employer_rate: form.employer_rate,
      employee_ceiling: form.employee_ceiling || null, employer_ceiling: form.employer_ceiling || null,
      effective_from: form.effective_from, effective_to: form.effective_to || null, note: '',
    }
    try {
      if (editingId) await update.mutateAsync({ schemeId: editingId, data: body })
      else await create.mutateAsync({ data: body })
    } catch (error) {
      handleMutationError(error, "Couldn't save the scheme version")
      return
    }
    await refetch()
    toast.success('Scheme version saved')
    setOpen(false)
    setSelectedCode(form.code)
  }

  async function doRemove(s: StatutorySchemeOut) {
    try {
      await remove.mutateAsync({ schemeId: s.id })
    } catch (error) {
      handleMutationError(error, "Couldn't remove the version")
      return
    }
    await refetch()
    toast.success('Version removed')
  }

  const schemeColumns = useMemo<DataGridColumn<StatutorySchemeOut>[]>(
    () => [
      { id: 'code', header: 'Scheme', cell: (s) => <span className="font-semibold text-ink uppercase">{s.code}</span> },
      { id: 'name', header: 'Name', cell: (s) => s.name },
      { id: 'status', header: 'Current status', cell: (s) => <Badge variant={s.enabled ? 'success' : 'neutral'}>{s.enabled ? 'enabled' : 'disabled'}</Badge> },
      { id: 'versions', header: 'Versions', align: 'right', cell: (s) => byCode.get(s.code)?.length ?? 1 },
    ],
    [byCode],
  )

  const versionColumns = useMemo<DataGridColumn<StatutorySchemeOut>[]>(
    () => [
      { id: 'from', header: 'Effective from', mono: true, cell: (s) => s.effective_from },
      { id: 'status', header: 'Status', cell: (s) => <Badge variant={s.enabled ? 'success' : 'neutral'}>{s.enabled ? 'enabled' : 'disabled'}</Badge> },
      { id: 'base', header: 'Base', cell: (s) => BASE_OPTIONS.find((o) => o.value === s.base)?.label ?? s.base },
      { id: 'ee', header: 'Employee', align: 'right', mono: true, cell: (s) => `${(Number(s.employee_rate ?? 0) * 100).toFixed(2)}%` },
      { id: 'er', header: 'Employer', align: 'right', mono: true, cell: (s) => `${(Number(s.employer_rate ?? 0) * 100).toFixed(2)}%` },
      {
        id: 'actions', header: '', align: 'right',
        cell: (s) => (canManage ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => openEdit(s)}>Edit</Button>
            <Button size="sm" variant="danger-outline" onClick={() => void doRemove(s)}>Remove</Button>
          </div>
        ) : null),
      },
    ],
    [canManage],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Statutory schemes']} title="Statutory schemes">
      <div className="flex flex-col gap-6">
        <DataGrid
          columns={schemeColumns}
          rows={latest}
          rowKey={(s) => s.code}
          loading={isLoading}
          onRowClick={(s) => setSelectedCode(s.code)}
          activeRowKey={selected}
          actions={canManage ? <Button onClick={openNewScheme}>Add scheme</Button> : undefined}
          emptyLabel="No statutory schemes configured"
        />

        {selected && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-body font-semibold text-ink uppercase">{selected} — versions</h2>
              {canManage && <Button variant="secondary" onClick={openNewVersion}>Add version</Button>}
            </div>
            <DataGrid
              columns={versionColumns}
              rows={versions}
              rowKey={(s) => s.id}
              pageSize={20}
              emptyLabel="No versions"
            />
          </section>
        )}
      </div>

      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title={editingId ? 'Edit version' : lockCode ? 'Add version' : 'Add scheme'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setOpen(false)} onPrimary={() => void save()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!valid} />}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Code" help="e.g. eobi, pf" error={errors.code}><Input value={form.code} disabled={lockCode} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Status"><Select options={STATUS_OPTIONS} value={form.enabled} onValueChange={(v) => setForm({ ...form, enabled: v })} /></Field>
          <Field label="Base"><Select options={BASE_OPTIONS} value={form.base} onValueChange={(v) => setForm({ ...form, base: v })} /></Field>
          {(form.base === 'minimum_wage' || form.base === 'fixed') && (
            <Field label="Base amount" error={errors.base_amount}><Input value={form.base_amount} onChange={(e) => setForm({ ...form, base_amount: e.target.value })} /></Field>
          )}
          <Field label="Effective from" error={errors.effective_from}><Input type="date" value={form.effective_from} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} /></Field>
          <Field label="Effective to" help="blank = open-ended"><Input type="date" value={form.effective_to} onChange={(e) => setForm({ ...form, effective_to: e.target.value })} /></Field>
          <Field label="Employee rate" help="fraction, e.g. 0.01" error={errors.employee_rate}><Input value={form.employee_rate} onChange={(e) => setForm({ ...form, employee_rate: e.target.value })} /></Field>
          <Field label="Employer rate" help="fraction, e.g. 0.05" error={errors.employer_rate}><Input value={form.employer_rate} onChange={(e) => setForm({ ...form, employer_rate: e.target.value })} /></Field>
          <Field label="Employee ceiling" help="blank = none" error={errors.employee_ceiling}><Input value={form.employee_ceiling} onChange={(e) => setForm({ ...form, employee_ceiling: e.target.value })} /></Field>
          <Field label="Employer ceiling" help="blank = none" error={errors.employer_ceiling}><Input value={form.employer_ceiling} onChange={(e) => setForm({ ...form, employer_ceiling: e.target.value })} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

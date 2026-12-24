import { useState } from 'react'
import { Alert, Button, Field, Input, PageLayout, Select, useToast } from '@easybiz/ui'
import { type StatutorySchemeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useSetStatutoryScheme, useStatutorySchemes } from './payrollAdmin'

const BASE_OPTIONS = [
  { value: 'minimum_wage', label: 'Minimum wage' },
  { value: 'basic', label: 'Basic salary' },
  { value: 'gross', label: 'Gross' },
  { value: 'taxable', label: 'Taxable earnings' },
  { value: 'fixed', label: 'Fixed amount' },
]
const ENABLED_OPTIONS = [{ value: 'true', label: 'Enabled' }, { value: 'false', label: 'Disabled' }]

function SchemeCard({ scheme, onSaved }: { scheme: StatutorySchemeOut; onSaved: () => void }) {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.tax.manage')
  const save = useSetStatutoryScheme()

  const [form, setForm] = useState({
    enabled: scheme.enabled ? 'true' : 'false',
    base: scheme.base ?? 'basic',
    base_amount: scheme.base_amount ?? '0',
    employee_rate: scheme.employee_rate ?? '0',
    employer_rate: scheme.employer_rate ?? '0',
    employee_ceiling: scheme.employee_ceiling ?? '',
    employer_ceiling: scheme.employer_ceiling ?? '',
  })

  async function submit() {
    try {
      await save.mutateAsync({ data: {
        code: scheme.code, name: scheme.name, enabled: form.enabled === 'true', base: form.base,
        base_amount: form.base_amount, employee_rate: form.employee_rate, employer_rate: form.employer_rate,
        employee_ceiling: form.employee_ceiling || null, employer_ceiling: form.employer_ceiling || null,
        effective_from: scheme.effective_from, effective_to: scheme.effective_to ?? null, note: scheme.note ?? '',
      } })
    } catch (error) {
      handleMutationError(error, "Couldn't save the scheme")
      return
    }
    onSaved()
    toast.success(`${scheme.name} saved`)
  }

  return (
    <section className="flex max-w-xl flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <h2 className="text-body font-semibold text-ink">{scheme.name}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status"><Select options={ENABLED_OPTIONS} value={form.enabled} onValueChange={(v) => setForm({ ...form, enabled: v })} /></Field>
        <Field label="Base"><Select options={BASE_OPTIONS} value={form.base} onValueChange={(v) => setForm({ ...form, base: v })} /></Field>
        {(form.base === 'minimum_wage' || form.base === 'fixed') && (
          <Field label="Base amount"><Input value={form.base_amount} onChange={(e) => setForm({ ...form, base_amount: e.target.value })} /></Field>
        )}
        <Field label="Employee rate"><Input value={form.employee_rate} onChange={(e) => setForm({ ...form, employee_rate: e.target.value })} /></Field>
        <Field label="Employer rate"><Input value={form.employer_rate} onChange={(e) => setForm({ ...form, employer_rate: e.target.value })} /></Field>
        <Field label="Employee ceiling"><Input value={form.employee_ceiling} onChange={(e) => setForm({ ...form, employee_ceiling: e.target.value })} /></Field>
        <Field label="Employer ceiling"><Input value={form.employer_ceiling} onChange={(e) => setForm({ ...form, employer_ceiling: e.target.value })} /></Field>
      </div>
      {canManage && <div><Button onClick={() => void submit()} loading={save.isPending}>Save</Button></div>}
    </section>
  )
}

export function StatutorySchemes() {
  const { data, isLoading, refetch } = useStatutorySchemes()
  const schemes = data ?? []

  return (
    <PageLayout breadcrumb={['Payroll', 'Statutory schemes']} title="Statutory schemes">
      <Alert variant="warn" title="Provisional rates" className="mb-4">
        Seeded rates are unverified defaults. Confirm EOBI/PF rates and ceilings with your accountant before enabling.
      </Alert>
      {isLoading
        ? <p className="text-ink-soft">Loading…</p>
        : (
          <div className="flex flex-col gap-6">
            {schemes.map((s) => <SchemeCard key={s.id} scheme={s} onSaved={() => void refetch()} />)}
          </div>
        )}
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import {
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
import { ApiError, type PayGroupOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreatePayGroup, usePayGroups, useUpdatePayGroup } from './payrollAdmin'

const FREQUENCIES = ['monthly', 'semi_monthly', 'fortnightly', 'weekly', 'daily']
const PRORATIONS = ['calendar_days', 'fixed_26', 'fixed_30']

type PanelState = { mode: 'add' } | { mode: 'edit'; group: PayGroupOut } | null

interface GroupForm {
  code: string
  name: string
  frequency: string
  proration: string
  hours_per_day: string
  rounding: string
  max_deduction_pct: string
  min_net: string
}

const EMPTY: GroupForm = { code: '', name: '', frequency: 'monthly', proration: 'calendar_days', hours_per_day: '8', rounding: '0.01', max_deduction_pct: '1.00', min_net: '0' }

export function PayGroups() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.paygroup.manage')

  const { data, isLoading, refetch } = usePayGroups()
  const createGroup = useCreatePayGroup()
  const updateGroup = useUpdatePayGroup()
  const groups = data ?? []

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<GroupForm>(EMPTY)
  const [codeError, setCodeError] = useState<string | null>(null)

  function setField<K extends keyof GroupForm>(key: K, value: GroupForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isEdit = panel?.mode === 'edit'
  const pending = createGroup.isPending || updateGroup.isPending
  const canSubmit = form.code.trim().length > 0 && form.name.trim().length > 0

  async function handleSubmit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    const body = {
      code: form.code.trim(), name: form.name.trim(), frequency: form.frequency,
      proration: form.proration, hours_per_day: form.hours_per_day, rounding: form.rounding,
      max_deduction_pct: form.max_deduction_pct, min_net: form.min_net,
    }
    try {
      if (panel.mode === 'edit') await updateGroup.mutateAsync({ payGroupId: panel.group.id, data: body })
      else await createGroup.mutateAsync({ data: body })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update pay group" : "Couldn't add pay group")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Pay group updated' : 'Pay group added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<PayGroupOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (g) => g.code, cell: (g) => g.code },
      { id: 'name', header: 'Name', filter: 'text', filterValue: (g) => g.name, cell: (g) => <span className="font-semibold text-ink">{g.name}</span> },
      { id: 'frequency', header: 'Frequency', filter: 'select', filterValue: (g) => g.frequency, cell: (g) => g.frequency },
      { id: 'proration', header: 'Proration', cell: (g) => g.proration },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Pay groups']} title="Pay groups" count={groups.length}>
      <DataGrid
        columns={columns}
        rows={groups}
        rowKey={(g) => g.id}
        loading={isLoading}
        onRowClick={(g) => { setForm({ code: g.code, name: g.name, frequency: g.frequency, proration: g.proration, hours_per_day: g.hours_per_day, rounding: g.rounding, max_deduction_pct: g.max_deduction_pct, min_net: g.min_net }); setCodeError(null); setPanel({ mode: 'edit', group: g }) }}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setCodeError(null); setPanel({ mode: 'add' }) }}>New pay group</Button> : undefined}
        pageSize={12}
        emptyLabel="No pay groups yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        eyebrow={isEdit ? `Pay group · ${panel.group.code}` : undefined}
        title={isEdit ? `Edit ${panel.group.name}` : 'New pay group'}
        onConfirm={() => void handleSubmit()}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void handleSubmit()} primaryLoading={pending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" error={codeError ?? undefined}>
              <Input value={form.code} onChange={(e) => setField('code', e.target.value)} />
            </Field>
            <Field label="Name"><Input value={form.name} onChange={(e) => setField('name', e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Frequency">
              <Select options={FREQUENCIES.map((f) => ({ value: f, label: f }))} value={form.frequency} onValueChange={(v) => setField('frequency', v)} />
            </Field>
            <Field label="Proration">
              <Select options={PRORATIONS.map((p) => ({ value: p, label: p }))} value={form.proration} onValueChange={(v) => setField('proration', v)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Hours per day"><Input value={form.hours_per_day} onChange={(e) => setField('hours_per_day', e.target.value)} /></Field>
            <Field label="Rounding step" help="e.g. 0.01 (2dp), 1 (whole units)">
              <Input value={form.rounding} onChange={(e) => setField('rounding', e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Max deduction %" help="cap on total deductions as a fraction of gross (0–1)">
              <Input value={form.max_deduction_pct} onChange={(e) => setField('max_deduction_pct', e.target.value)} />
            </Field>
            <Field label="Minimum net" help="floor deferrable deductions may not breach; 0 = off">
              <Input value={form.min_net} onChange={(e) => setField('min_net', e.target.value)} />
            </Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

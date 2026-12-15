import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  SidePanel,
  StatusChip,
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type HrPolicyOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { usePolicies, usePolicyAcks, usePolicyEmployees, useCreatePolicy, useUpdatePolicy } from './policyAdmin'
import { ackSummary } from './policyForm'
import { formatComplianceDate } from './complianceForm'

type Panel = { mode: 'add' } | { mode: 'edit'; policy: HrPolicyOut } | null

interface PolicyForm {
  code: string
  name: string
  version: string
  body: string
  isActive: boolean
}

const EMPTY_FORM: PolicyForm = { code: '', name: '', version: '1', body: '', isActive: true }

/**
 * Policies (Lifecycle & compliance): the policy register with version and last-updated date, plus
 * a detail panel that edits the policy and shows acknowledgement progress for its current version —
 * how many of the active workforce have acknowledged, and who's still outstanding. `hr.settings.manage`
 * gates add/edit (and the menu); ack progress needs `hr.employee.read`.
 *
 * Deferred (needs backend): a per-row acknowledged count (no aggregate endpoint — progress is shown
 * per-policy in the panel to avoid an N+1 on the list), and a "Send reminder" action (no endpoint yet).
 */
export function Policies() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')
  const canReadEmployees = hasPermission('hr.employee.read')

  const { data: policiesData, isLoading, refetch } = usePolicies()
  const createPolicy = useCreatePolicy()
  const updatePolicy = useUpdatePolicy()

  const policies = policiesData ?? []

  const [panel, setPanel] = useState<Panel>(null)
  const [form, setForm] = useState<PolicyForm>(EMPTY_FORM)
  const [codeError, setCodeError] = useState<string | null>(null)

  const editingId = panel?.mode === 'edit' ? panel.policy.id : ''
  const { data: acksData } = usePolicyAcks(editingId, canReadEmployees)
  const { data: employeesData } = usePolicyEmployees(canReadEmployees && panel?.mode === 'edit')

  const summary = useMemo(() => {
    if (panel?.mode !== 'edit') return null
    return ackSummary(acksData ?? [], panel.policy.version, employeesData ?? [])
  }, [panel, acksData, employeesData])

  function openAdd() {
    setForm(EMPTY_FORM)
    setCodeError(null)
    setPanel({ mode: 'add' })
  }

  function openEdit(policy: HrPolicyOut) {
    setForm({ code: policy.code, name: policy.name, version: policy.version, body: policy.body, isActive: policy.is_active })
    setCodeError(null)
    setPanel({ mode: 'edit', policy })
  }

  const isEdit = panel?.mode === 'edit'
  const canSubmit = form.code.trim().length > 0 && form.name.trim().length > 0
  const pending = createPolicy.isPending || updatePolicy.isPending

  async function handleSubmit() {
    if (!panel || !canSubmit) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await updatePolicy.mutateAsync({
          policyId: panel.policy.id,
          data: {
            code: form.code.trim(),
            name: form.name.trim(),
            version: form.version.trim() || '1',
            body: form.body,
            is_active: form.isActive,
          },
        })
      } else {
        await createPolicy.mutateAsync({
          data: { code: form.code.trim(), name: form.name.trim(), version: form.version.trim() || '1', body: form.body },
        })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update policy" : "Couldn't add policy")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Policy updated' : 'Policy added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<HrPolicyOut>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        mono: true,
        filter: 'text',
        filterValue: (policy) => policy.code,
        cell: (policy) => policy.code,
      },
      {
        id: 'name',
        header: 'Policy',
        filter: 'text',
        filterValue: (policy) => policy.name,
        cell: (policy) => <span className="font-semibold text-ink">{policy.name}</span>,
      },
      { id: 'version', header: 'Version', mono: true, cell: (policy) => policy.version },
      { id: 'updated', header: 'Updated', cell: (policy) => formatComplianceDate(policy.created_at.slice(0, 10)) },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (policy) => (policy.is_active ? 'Active' : 'Inactive'),
        cell: (policy) => <StatusChip status={policy.is_active ? 'active' : 'inactive'} />,
      },
    ],
    [],
  )

  const outstandingPreview = summary ? summary.outstanding.slice(0, 8) : []
  const outstandingMore = summary ? summary.outstanding.length - outstandingPreview.length : 0

  return (
    <PageLayout breadcrumb={['Lifecycle & compliance', 'Policies']} title="Policies" count={policies.length}>
      <DataGrid
        columns={columns}
        rows={policies}
        rowKey={(policy) => policy.id}
        loading={isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>Add policy</Button> : undefined}
        pageSize={12}
        emptyLabel="No policies yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        eyebrow={isEdit ? `Policy · ${panel.policy.code}` : undefined}
        title={isEdit ? 'Edit policy' : 'Add policy'}
        onConfirm={canManage ? () => void handleSubmit() : undefined}
        footer={
          canManage ? (
            <DialogFooter
              primaryLabel={isEdit ? 'Save' : 'Add policy'}
              onCancel={() => setPanel(null)}
              onPrimary={() => void handleSubmit()}
              primaryLoading={pending}
              primaryDisabled={!canSubmit}
            />
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" error={codeError ?? undefined}>
              <Input value={form.code} onChange={(event) => setForm((prev) => ({ ...prev, code: event.target.value }))} disabled={!canManage} />
            </Field>
            <Field label="Version">
              <Input value={form.version} onChange={(event) => setForm((prev) => ({ ...prev, version: event.target.value }))} disabled={!canManage} />
            </Field>
          </div>
          <Field label="Name">
            <Input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} disabled={!canManage} />
          </Field>
          <Field label="Body">
            <TextArea rows={6} value={form.body} onChange={(event) => setForm((prev) => ({ ...prev, body: event.target.value }))} disabled={!canManage} />
          </Field>
          {isEdit && canManage && (
            <Checkbox
              label="Active"
              checked={form.isActive}
              onCheckedChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked === true }))}
            />
          )}

          {isEdit && canReadEmployees && summary && (
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <SectionHeading>Acknowledgement · v{panel.policy.version}</SectionHeading>
              <p className="text-body text-ink">
                Acknowledged by {summary.acknowledged} of {summary.total}
              </p>
              {summary.outstanding.length > 0 ? (
                <Alert variant="warn">
                  {summary.outstanding.length} outstanding: {outstandingPreview.join(', ')}
                  {outstandingMore > 0 ? ` and ${outstandingMore} more` : ''}.
                </Alert>
              ) : summary.total > 0 ? (
                <p className="text-small text-muted">Everyone has acknowledged this version.</p>
              ) : null}
            </div>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageHeader,
  Select,
  SidePanel,
  TextArea,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type EvaluateOut, type PolicyOut, type PolicyPatch } from '@easybiz/api-client'
import { ConditionBuilder } from './ConditionBuilder'
import { emptyLeaf, formatCondition, validateCondition, type ConditionNode } from './condition'
import {
  effectLabel,
  effectTone,
  PERMISSION_PLACEHOLDER,
  permissionOptions,
  policyName,
  useCreatePolicy,
  useDeletePolicy,
  useEvaluatePolicy,
  useInvalidatePolicies,
  usePermissionCatalog,
  usePolicies,
  usePolicy,
  useUpdatePolicy,
} from './policyAdmin'
import { useAuth } from '../../auth/AuthContext'

/**
 * The permission control element for a `<Field label="Permission">` — a catalog `Select` when the
 * catalog is readable, else a free-text `Input`. Returns the element directly (not a wrapper
 * component) so `Field` can inject its label-association id into the real control.
 */
function permissionControl(
  value: string,
  onChange: (value: string) => void,
  options: { value: string; label: string }[],
  canPick: boolean,
) {
  if (!canPick) {
    return (
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="core.resource.action"
      />
    )
  }
  return (
    <Select
      options={options}
      value={value === '' ? PERMISSION_PLACEHOLDER : value}
      onValueChange={(next) => onChange(next === PERMISSION_PLACEHOLDER ? '' : next)}
    />
  )
}

const EFFECT_OPTIONS = [
  { value: 'allow_if', label: 'Allow' },
  { value: 'deny_if', label: 'Deny' },
]

const DECISION_CAVEAT =
  "Tests policy rules (ABAC) only — the real check also requires the base permission (RBAC), and reads the user's stored attributes."

interface ToastState {
  title: string
  description?: string
}

/** Typed input text -> a finite number, defaulting to 0 for anything unparsable. */
function parsePriority(text: string): number {
  const value = Number(text)
  return Number.isFinite(value) ? value : 0
}

/** A plain JSON object textarea's text -> a parsed object, or throws with a labeled message. */
function parseJsonObject(text: string, label: string): Record<string, unknown> {
  const trimmed = text.trim()
  if (trimmed === '') return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error(`${label} must be valid JSON`)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object`)
  }
  return parsed as Record<string, unknown>
}

/** The effect chip: deny reads as a warning (it blocks), allow is neutral. */
function EffectChip({ effect }: { effect: string }) {
  const warn = effectTone(effect) === 'warn'
  return (
    <span
      className={
        warn
          ? 'inline-flex items-center rounded-full border border-warn bg-warn-tint px-2 py-0.5 text-small font-medium text-warn-ink'
          : 'inline-flex items-center rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-small font-medium text-ink'
      }
    >
      {effectLabel(effect)}
    </span>
  )
}

/**
 * Tenant Policies: a DataGrid (name/effect/action/condition), a create-or-edit SidePanel built
 * around the ConditionBuilder, and a separate decision-tester SidePanel that dry-runs
 * EvaluatePolicy against a typed-in subject/resource/context.
 */
export function Policies() {
  const navigate = useNavigate()
  const policiesQuery = usePolicies()
  const createPolicy = useCreatePolicy()
  const updatePolicy = useUpdatePolicy()
  const deletePolicy = useDeletePolicy()
  const evaluatePolicy = useEvaluatePolicy()
  const invalidatePolicies = useInvalidatePolicies()
  const { hasPermission } = useAuth()
  const canReadCatalog = hasPermission('core.role.read')
  const catalogQuery = usePermissionCatalog(canReadCatalog)
  const canPickPermission = canReadCatalog && catalogQuery.data !== undefined
  const permOptions = useMemo(() => permissionOptions(catalogQuery.data ?? []), [catalogQuery.data])

  const policies = policiesQuery.data ?? []

  const [panelMode, setPanelMode] = useState<'create' | 'edit' | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const policyQuery = usePolicy(panelMode === 'edit' ? editingId : null)
  const policy = panelMode === 'edit' ? policyQuery.data ?? null : null

  const [permissionInput, setPermissionInput] = useState('')
  const [effectInput, setEffectInput] = useState('allow_if')
  const [priorityInput, setPriorityInput] = useState('0')
  const [descriptionInput, setDescriptionInput] = useState('')
  const [conditionInput, setConditionInput] = useState<ConditionNode>(emptyLeaf())
  const [isActiveInput, setIsActiveInput] = useState(true)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)

  // Seeds the form once the edited policy's GET resolves — mirrors the Roles screen's
  // re-seed-on-load effect.
  useEffect(() => {
    if (panelMode !== 'edit' || !policy) return
    setPermissionInput(policy.permission)
    setEffectInput(policy.effect)
    setPriorityInput(String(policy.priority))
    setDescriptionInput(policy.description)
    setConditionInput(policy.condition as unknown as ConditionNode)
    setIsActiveInput(policy.is_active)
  }, [panelMode, policy])

  const [testerOpen, setTesterOpen] = useState(false)
  const [testPermission, setTestPermission] = useState('')
  const [testSubjectText, setTestSubjectText] = useState('{}')
  const [testResourceText, setTestResourceText] = useState('{}')
  const [testContextText, setTestContextText] = useState('{}')
  const [testParseError, setTestParseError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<EvaluateOut | null>(null)

  /** A 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setToast({ title, description })
  }

  function openCreate() {
    setPanelMode('create')
    setEditingId(null)
    setPermissionInput('')
    setEffectInput('allow_if')
    setPriorityInput('0')
    setDescriptionInput('')
    setConditionInput(emptyLeaf())
    setIsActiveInput(true)
    setConfirmDelete(false)
  }

  function openEdit(row: PolicyOut) {
    setPanelMode('edit')
    setEditingId(row.id)
    setConfirmDelete(false)
  }

  function closePanel() {
    setPanelMode(null)
    setEditingId(null)
    setConfirmDelete(false)
  }

  /** Only the fields that actually changed from the loaded policy — a no-op PATCH is skipped. */
  function buildPatchBody(current: PolicyOut): PolicyPatch {
    const data: PolicyPatch = {}
    if (permissionInput !== current.permission) data.permission = permissionInput
    if (effectInput !== current.effect) data.effect = effectInput
    if (JSON.stringify(conditionInput) !== JSON.stringify(current.condition)) {
      data.condition = conditionInput as unknown as PolicyPatch['condition']
    }
    const priority = parsePriority(priorityInput)
    if (priority !== current.priority) data.priority = priority
    if (descriptionInput !== current.description) data.description = descriptionInput
    if (isActiveInput !== current.is_active) data.is_active = isActiveInput
    return data
  }

  async function handleSave() {
    // The ConditionBuilder already surfaces this message inline (its ConditionSummary) —
    // blocking here just stops the mutation from firing on a tree the server would 422 anyway.
    if (validateCondition(conditionInput)) return

    setSaving(true)
    try {
      if (panelMode === 'create') {
        await createPolicy.mutateAsync({
          data: {
            permission: permissionInput,
            effect: effectInput,
            condition: conditionInput as unknown as Record<string, unknown>,
            priority: parsePriority(priorityInput),
            description: descriptionInput,
          },
        })
      } else if (panelMode === 'edit' && policy) {
        const patch = buildPatchBody(policy)
        if (Object.keys(patch).length > 0) {
          await updatePolicy.mutateAsync({ policyId: policy.id, data: patch })
        }
      } else {
        setSaving(false)
        return
      }
    } catch (error) {
      // Panel stays open so the admin can fix and retry.
      handleMutationError(error, "Couldn't save policy")
      setSaving(false)
      return
    }

    setSaving(false)
    closePanel()
    try {
      await invalidatePolicies()
    } catch {
      // The mutation already landed; a stale list is the worst case, not a failed save.
    }
  }

  async function handleDelete() {
    if (!policy) return
    try {
      await deletePolicy.mutateAsync({ policyId: policy.id })
      closePanel()
      await invalidatePolicies()
    } catch (error) {
      handleMutationError(error, "Couldn't delete policy")
    }
  }

  function openTester() {
    setTestPermission('')
    setTestSubjectText('{}')
    setTestResourceText('{}')
    setTestContextText('{}')
    setTestParseError(null)
    setTestResult(null)
    setTesterOpen(true)
  }

  async function handleRunTest() {
    setTestParseError(null)
    setTestResult(null)
    let subject: Record<string, unknown>
    let resource: Record<string, unknown>
    let context: Record<string, unknown>
    try {
      subject = parseJsonObject(testSubjectText, 'Subject')
      resource = parseJsonObject(testResourceText, 'Resource')
      context = parseJsonObject(testContextText, 'Context')
    } catch (error) {
      setTestParseError(error instanceof Error ? error.message : 'Invalid JSON')
      return
    }
    try {
      const result = await evaluatePolicy.mutateAsync({
        data: { permission: testPermission, subject, resource, context },
      })
      setTestResult(result)
    } catch (error) {
      handleMutationError(error, "Couldn't run the test")
    }
  }

  const columns = useMemo<DataGridColumn<PolicyOut>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        sortable: true,
        sortValue: (p) => policyName(p),
        filterValue: (p) => `${policyName(p)} ${p.permission}`,
        cell: (p) => (
          <div className="flex items-center gap-2">
            <span>{policyName(p)}</span>
            {!p.is_active && <Badge>Inactive</Badge>}
          </div>
        ),
      },
      {
        id: 'effect',
        header: 'Effect',
        cell: (p) => <EffectChip effect={p.effect} />,
      },
      {
        id: 'action',
        header: 'Action',
        mono: true,
        cell: (p) => p.permission,
      },
      {
        id: 'when',
        header: 'When',
        cell: (p) => (
          <span className="text-small text-muted">{formatCondition(p.condition as unknown as ConditionNode)}</span>
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={['Company', 'Policies']}
        title="Policies"
        count={policies.length}
        actions={<Button variant="secondary" onClick={openTester}>Test decision</Button>}
      />

      <DataGrid
        columns={columns}
        rows={policies}
        rowKey={(p) => p.id}
        loading={policiesQuery.isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Search policies"
        actions={<Button onClick={openCreate}>New policy</Button>}
        emptyLabel="No policies yet"
      />

      <SidePanel
        open={panelMode !== null}
        onOpenChange={(open) => !open && closePanel()}
        title={panelMode === 'create' ? 'New policy' : policy ? policyName(policy) : 'Policy'}
        onConfirm={() => void handleSave()}
        footer={
          <DialogFooter
            primaryLabel={panelMode === 'create' ? 'Create' : 'Save'}
            onCancel={closePanel}
            onPrimary={() => void handleSave()}
            primaryLoading={saving}
            primaryDisabled={
              permissionInput.trim().length === 0 || (panelMode === 'edit' && policyQuery.isLoading)
            }
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Permission">
            {permissionControl(permissionInput, setPermissionInput, permOptions, canPickPermission)}
          </Field>

          <Field label="Effect">
            <Select aria-label="Effect" options={EFFECT_OPTIONS} value={effectInput} onValueChange={setEffectInput} />
          </Field>

          <Field label="Priority">
            <Input
              type="number"
              value={priorityInput}
              onChange={(event) => setPriorityInput(event.target.value)}
            />
          </Field>

          <Field label="Description">
            <Input value={descriptionInput} onChange={(event) => setDescriptionInput(event.target.value)} />
          </Field>

          {panelMode === 'edit' ? (
            <Checkbox
              label="Active"
              checked={isActiveInput}
              onCheckedChange={(checked) => setIsActiveInput(checked === true)}
            />
          ) : (
            <p className="text-small text-muted">New policies start active.</p>
          )}

          <section className="flex flex-col gap-2">
            <h2 className="text-label font-bold uppercase text-ink-soft">Condition</h2>
            <p className="text-small text-muted">
              A path is an attribute name the feature provides at the permission check.{' '}
              <span className="font-medium">subject</span> = the acting user&apos;s attributes (set on
              Users, e.g. <code className="font-mono">approval_limit</code>);{' '}
              <span className="font-medium">resource</span>/<span className="font-medium">context</span>{' '}
              come from the code enforcing the permission (e.g.{' '}
              <code className="font-mono">resource.hours</code> on timesheet approval). An attribute a
              feature doesn&apos;t provide never matches.
            </p>
            <ConditionBuilder value={conditionInput} onChange={setConditionInput} />
          </section>

          {panelMode === 'edit' && (
            <section className="flex flex-col gap-2">
              {confirmDelete ? (
                <Alert variant="warn" title="Delete this policy?">
                  <div className="flex flex-col gap-3">
                    <p>This can't be undone.</p>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
                        Cancel
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={deletePolicy.isPending}
                        onClick={() => void handleDelete()}
                      >
                        Confirm delete
                      </Button>
                    </div>
                  </div>
                </Alert>
              ) : (
                <Button variant="danger-link" size="sm" className="self-start" onClick={() => setConfirmDelete(true)}>
                  Delete…
                </Button>
              )}
            </section>
          )}
        </div>
      </SidePanel>

      <SidePanel
        open={testerOpen}
        onOpenChange={setTesterOpen}
        title="Test decision"
        description={DECISION_CAVEAT}
        onConfirm={() => void handleRunTest()}
        footer={
          <DialogFooter
            cancelLabel="Close"
            primaryLabel="Run test"
            onCancel={() => setTesterOpen(false)}
            onPrimary={() => void handleRunTest()}
            primaryLoading={evaluatePolicy.isPending}
            primaryDisabled={testPermission.trim().length === 0}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Permission">
            {permissionControl(testPermission, setTestPermission, permOptions, canPickPermission)}
          </Field>
          <Field label="Subject (JSON)">
            <TextArea value={testSubjectText} onChange={(event) => setTestSubjectText(event.target.value)} />
          </Field>
          <Field label="Resource (JSON)">
            <TextArea value={testResourceText} onChange={(event) => setTestResourceText(event.target.value)} />
          </Field>
          <Field label="Context (JSON)">
            <TextArea value={testContextText} onChange={(event) => setTestContextText(event.target.value)} />
          </Field>

          {testParseError && (
            <p role="alert" className="text-small text-warn">
              {testParseError}
            </p>
          )}

          {testResult && (
            <div className="flex flex-col gap-2 rounded-md border border-line p-3">
              <span
                className={
                  testResult.allowed
                    ? 'inline-flex w-fit items-center rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-small font-medium text-ink'
                    : 'inline-flex w-fit items-center rounded-full border border-warn bg-warn-tint px-2 py-0.5 text-small font-medium text-warn-ink'
                }
              >
                {testResult.allowed ? 'Allowed' : 'Denied'}
              </span>
              <p className="text-small text-ink">Decided by: {testResult.decided_by ?? '—'}</p>
              <p className="text-small text-muted">{testResult.reason}</p>
            </div>
          )}
        </div>
      </SidePanel>

      <Toast
        open={toast !== null}
        onOpenChange={(open) => !open && setToast(null)}
        variant="warn"
        title={toast?.title ?? ''}
        description={toast?.description}
      />
    </div>
  )
}

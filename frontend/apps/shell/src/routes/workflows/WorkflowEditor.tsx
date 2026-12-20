import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Checkbox, Field, Input, PageLayout, Select, Spinner, useToast } from '@easybiz/ui'
import type { DefinitionIn, StepIn, StepOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useRoles } from '../roles/roleAdmin'
import { useUsers } from '../users/userAdmin'
import { ConditionBuilder } from '../policies/ConditionBuilder'
import { validateCondition, type ConditionNode, type LeafNode } from '../policies/condition'
import {
  useCreateWorkflowDefinition,
  useDeleteWorkflowDefinition,
  useUpdateWorkflowDefinition,
  useWorkflowDefinition,
  useWorkflowRequestTypes,
} from './workflowAdmin'

const APPROVER_TYPES = [
  { value: 'employee_manager', label: "Employee's manager" },
  { value: 'role', label: 'Role' },
  { value: 'user', label: 'User' },
  { value: 'org_manager', label: 'Org-unit manager' },
]
const RULES = [
  { value: 'all_of', label: 'All of' },
  { value: 'any_of', label: 'Any of' },
]
const ON_EMPTY = [
  { value: 'block', label: 'Block (no approver → stop)' },
  { value: 'skip', label: 'Skip (no approver → next step)' },
]

const NO_FALLBACK = '__none__'

/** A new leaf seeded in the `context` root — a workflow step only evaluates `context.*`. */
function contextLeaf(): LeafNode {
  return { op: 'eq', left: { var: 'context.' }, right: '' }
}

interface StepForm {
  name: string
  approver_type: string
  approver_ref: string
  fallback_role: string
  rule: string
  min_approvals: number
  on_empty: string
  require_context: string[]
  condition: ConditionNode | null
}

function blankStep(): StepForm {
  return {
    name: '',
    approver_type: 'employee_manager',
    approver_ref: '',
    fallback_role: '',
    rule: 'all_of',
    min_approvals: 1,
    on_empty: 'block',
    require_context: [],
    condition: null,
  }
}

function stepFromOut(step: StepOut): StepForm {
  const condition = step.condition && Object.keys(step.condition).length > 0 ? (step.condition as unknown as ConditionNode) : null
  return {
    name: step.name,
    approver_type: step.approver_type,
    approver_ref: step.approver_ref,
    fallback_role: step.fallback_role,
    rule: step.rule,
    min_approvals: step.min_approvals,
    on_empty: step.on_empty,
    require_context: step.require_context ?? [],
    condition,
  }
}

/** Full-page create/edit for a workflow definition and its ordered steps. */
export function WorkflowEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const handleError = useMutationErrorHandler()
  const definitionId = id ?? null

  const { data: existing, isLoading } = useWorkflowDefinition(definitionId)
  const { data: rolesData } = useRoles()
  const { data: usersData } = useUsers()
  const { data: requestTypesData } = useWorkflowRequestTypes()
  const createMutation = useCreateWorkflowDefinition()
  const updateMutation = useUpdateWorkflowDefinition()
  const deleteMutation = useDeleteWorkflowDefinition()

  const [requestType, setRequestType] = useState('')
  const [name, setName] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [autoApprove, setAutoApprove] = useState(false)
  const [steps, setSteps] = useState<StepForm[]>([blankStep()])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (existing && !loaded) {
      setRequestType(existing.request_type)
      setName(existing.name)
      setIsActive(existing.is_active)
      setAutoApprove(existing.auto_approve_when_no_step)
      setSteps(existing.steps.map(stepFromOut)) // keep a 0-step (auto-approve) definition as-is
      setLoaded(true)
    }
  }, [existing, loaded])

  // Re-arm the load latch when the edited id changes, so navigating editor→editor reloads.
  useEffect(() => {
    setLoaded(false)
  }, [id])

  const roleOptions = useMemo(
    () => (rolesData ?? []).map((r) => ({ value: r.name, label: r.name })),
    [rolesData],
  )
  const userOptions = useMemo(
    () => (usersData ?? []).map((u) => ({ value: u.id, label: u.email })),
    [usersData],
  )
  const requestTypes = useMemo(() => requestTypesData ?? [], [requestTypesData])
  const requestTypeOptions = useMemo(
    () => requestTypes.map((t) => ({ value: t.request_type, label: t.request_type })),
    [requestTypes],
  )
  // Context keys the selected request type's submit() provides — the step required-context pick-list.
  const contextKeys = useMemo(
    () => requestTypes.find((t) => t.request_type === requestType)?.context_keys ?? [],
    [requestTypes, requestType],
  )

  function patchStep(index: number, patch: Partial<StepForm>) {
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  }

  function build(): DefinitionIn {
    return {
      request_type: requestType.trim(),
      name: name.trim(),
      is_active: isActive,
      auto_approve_when_no_step: autoApprove,
      steps: steps.map((s, index) => ({
        order: index + 1,
        name: s.name.trim(),
        condition: (s.condition ?? {}) as StepIn['condition'],
        approver_type: s.approver_type,
        approver_ref: s.approver_type === 'role' || s.approver_type === 'user' ? s.approver_ref : '',
        fallback_role: s.fallback_role,
        rule: s.rule,
        min_approvals: s.min_approvals,
        on_empty: s.on_empty,
        require_context: s.require_context,
      })),
    }
  }

  function firstConditionError(): string | undefined {
    for (const step of steps) {
      if (step.condition) {
        const err = validateCondition(step.condition)
        if (err) return `Step "${step.name || 'unnamed'}": ${err}`
      }
    }
    return undefined
  }

  async function save() {
    const conditionError = firstConditionError()
    if (conditionError) {
      toast.error("Can't save workflow", conditionError)
      return
    }
    const data = build()
    try {
      if (definitionId) {
        await updateMutation.mutateAsync({ definitionId, data })
      } else {
        await createMutation.mutateAsync({ data })
      }
    } catch (error) {
      handleError(error, "Couldn't save workflow")
      return
    }
    toast.success('Workflow saved')
    navigate('/workflows')
  }

  async function remove() {
    if (!definitionId) return
    try {
      await deleteMutation.mutateAsync({ definitionId })
    } catch (error) {
      handleError(error, "Couldn't delete workflow")
      return
    }
    toast.success('Workflow deleted')
    navigate('/workflows')
  }

  if (definitionId && isLoading) {
    return (
      <PageLayout breadcrumb={['Company', 'Workflows']} title="Workflow">
        <Spinner />
      </PageLayout>
    )
  }

  const saving = createMutation.isPending || updateMutation.isPending

  return (
    <PageLayout breadcrumb={['Company', 'Workflows', definitionId ? name || 'Edit' : 'New']} title={definitionId ? name || 'Workflow' : 'New workflow'}>
      <div className="flex max-w-3xl flex-col gap-6">
        <section className="flex flex-col gap-4">
          <Field
            label="Request type"
            help={definitionId ? "A workflow's request type can't be changed — create a new workflow instead." : 'The approvable action this workflow governs.'}
          >
            {definitionId ? (
              <Input value={requestType} disabled />
            ) : (
              <Select
                aria-label="Request type"
                options={requestTypeOptions}
                value={requestType}
                onValueChange={setRequestType}
              />
            )}
          </Field>
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Leave approval" />
          </Field>
          <label className="flex items-center gap-2 text-body">
            <Checkbox checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} /> Active
          </label>
          <label className="flex items-center gap-2 text-body">
            <Checkbox checked={autoApprove} onCheckedChange={(v) => setAutoApprove(v === true)} />
            Auto-approve when no step applies
          </label>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-h3 text-ink">Steps</h2>
          {steps.map((step, index) => (
            <div key={index} className="flex flex-col gap-3 rounded-md border border-line p-4">
              <div className="flex items-center justify-between">
                <span className="text-small text-muted">Step {index + 1}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove step ${index + 1}`}
                  onClick={() => setSteps((prev) => prev.filter((_, i) => i !== index))}
                >
                  Remove
                </Button>
              </div>
              <Field label="Step name">
                <Input value={step.name} onChange={(e) => patchStep(index, { name: e.target.value })} placeholder="Manager" />
              </Field>
              <Field label="Approver">
                <Select
                  aria-label={`Step ${index + 1} approver type`}
                  options={APPROVER_TYPES}
                  value={step.approver_type}
                  onValueChange={(v) => patchStep(index, { approver_type: v, approver_ref: '' })}
                />
              </Field>
              {step.approver_type === 'role' && (
                <Field label="Role">
                  <Select
                    aria-label={`Step ${index + 1} role`}
                    options={roleOptions}
                    value={step.approver_ref}
                    onValueChange={(v) => patchStep(index, { approver_ref: v })}
                  />
                </Field>
              )}
              {step.approver_type === 'user' && (
                <Field label="User">
                  <Select
                    aria-label={`Step ${index + 1} user`}
                    options={userOptions}
                    value={step.approver_ref}
                    onValueChange={(v) => patchStep(index, { approver_ref: v })}
                  />
                </Field>
              )}
              <Field label="Fallback role" help="Used when the approver above resolves to nobody.">
                <Select
                  aria-label={`Step ${index + 1} fallback role`}
                  options={[{ value: NO_FALLBACK, label: '— none —' }, ...roleOptions]}
                  value={step.fallback_role || NO_FALLBACK}
                  onValueChange={(v) => patchStep(index, { fallback_role: v === NO_FALLBACK ? '' : v })}
                />
              </Field>
              <div className="flex flex-wrap gap-3">
                <Field label="Rule">
                  <Select
                    aria-label={`Step ${index + 1} rule`}
                    options={RULES}
                    value={step.rule}
                    onValueChange={(v) => patchStep(index, { rule: v })}
                  />
                </Field>
                <Field label="Min approvals">
                  <Input
                    type="number"
                    min={1}
                    aria-label={`Step ${index + 1} min approvals`}
                    value={String(step.min_approvals)}
                    onChange={(e) => patchStep(index, { min_approvals: Math.max(1, Number(e.target.value) || 1) })}
                  />
                </Field>
                <Field label="No approver">
                  <Select
                    aria-label={`Step ${index + 1} on empty`}
                    options={ON_EMPTY}
                    value={step.on_empty}
                    onValueChange={(v) => patchStep(index, { on_empty: v })}
                  />
                </Field>
              </div>
              <Field label="Required context keys" help="The step blocks if any selected key is missing from the request.">
                {(() => {
                  const options = [...new Set([...contextKeys, ...step.require_context])]
                  if (options.length === 0) {
                    return <p className="text-small text-muted">Pick a request type to choose its context keys.</p>
                  }
                  return (
                    <div className="flex flex-wrap gap-3">
                      {options.map((key) => (
                        <Checkbox
                          key={key}
                          label={key}
                          checked={step.require_context.includes(key)}
                          onCheckedChange={(c) =>
                            patchStep(index, {
                              require_context:
                                c === true
                                  ? [...step.require_context, key]
                                  : step.require_context.filter((k) => k !== key),
                            })
                          }
                        />
                      ))}
                    </div>
                  )
                })()}
              </Field>
              <label className="flex items-center gap-2 text-small text-muted">
                <Checkbox
                  aria-label={`Step ${index + 1} add routing condition`}
                  checked={step.condition !== null}
                  onCheckedChange={(v) => patchStep(index, { condition: v === true ? contextLeaf() : null })}
                />
                Only apply this step when a condition holds
              </label>
              {step.condition !== null && (
                <ConditionBuilder
                  value={step.condition}
                  onChange={(next) => patchStep(index, { condition: next })}
                  allowedRoots={['context']}
                  defaultLeaf={contextLeaf}
                />
              )}
            </div>
          ))}
          <div>
            <Button variant="secondary" size="sm" onClick={() => setSteps((prev) => [...prev, blankStep()])}>
              + Add step
            </Button>
          </div>
        </section>

        <div className="flex items-center gap-3">
          <Button onClick={() => void save()} loading={saving}>
            Save
          </Button>
          <Button variant="secondary" onClick={() => navigate('/workflows')}>
            Cancel
          </Button>
          {definitionId && (
            <Button variant="danger-outline" onClick={() => void remove()} loading={deleteMutation.isPending}>
              Delete
            </Button>
          )}
        </div>
      </div>
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import {
  Button,
  DialogFooter,
  EmptyState,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  Spinner,
  TagInput,
  type SelectOption,
} from '@easybiz/ui'
import { type OrgUnitOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  flattenTree,
  subtreeIds,
  useCreateOrgUnit,
  useDeleteOrgUnit,
  useOrgUnits,
  useSetOrgUnitMembers,
  useTenantUsers,
  useUpdateOrgUnit,
} from './orgAdmin'

const NO_PARENT = '' // the "top level" sentinel for the parent Select
const NO_MANAGER = '' // the "no manager" sentinel for the manager Select

const KIND_OPTIONS: SelectOption[] = [
  { value: 'company', label: 'Company' },
  { value: 'division', label: 'Division' },
  { value: 'department', label: 'Department' },
  { value: 'team', label: 'Team' },
]
const kindLabel = (kind: string) =>
  KIND_OPTIONS.find((option) => option.value === kind)?.label ?? kind

/**
 * Company / Org tree: an expandable tree of units (UNIT · MANAGER · PEOPLE), a right SidePanel
 * to rename a unit, set its manager + people + parent, add a sub-unit, or remove it, and an
 * Add-unit SidePanel. Everything is read-only without `core.org.manage`.
 */
export function OrgTree() {
  const { hasPermission } = useAuth()
  const handleMutationError = useMutationErrorHandler()
  const canManage = hasPermission('core.org.manage')

  const { data: roots, isLoading, refetch } = useOrgUnits()
  const { data: usersData } = useTenantUsers()
  const createUnit = useCreateOrgUnit()
  const updateUnit = useUpdateOrgUnit()
  const deleteUnit = useDeleteOrgUnit()
  const setMembers = useSetOrgUnitMembers()

  const units = roots ?? []
  const users = usersData ?? []
  const flat = useMemo(() => flattenTree(units), [units])
  const byId = useMemo(() => new Map(flat.map((row) => [row.unit.id, row.unit])), [flat])

  const userOptions = useMemo<SelectOption[]>(
    () => users.map((user) => ({ value: user.id, label: user.email })),
    [users],
  )
  // People is a tag input over user emails (unique) — map back to ids for the members API.
  const userEmails = useMemo(() => users.map((user) => user.email), [users])
  const emailToId = useMemo(() => new Map(users.map((user) => [user.email, user.id])), [users])
  const idToEmail = useMemo(() => new Map(users.map((user) => [user.id, user.email])), [users])

  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = selectedId ? (byId.get(selectedId) ?? null) : null
  const [name, setName] = useState('')
  const [kind, setKind] = useState('department')
  const [managerId, setManagerId] = useState(NO_MANAGER)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [parentId, setParentId] = useState(NO_PARENT)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [saving, setSaving] = useState(false)

  const [addOpen, setAddOpen] = useState(false)
  const [addName, setAddName] = useState('')
  const [addKind, setAddKind] = useState('department')
  const [addParentId, setAddParentId] = useState(NO_PARENT)

  function toggle(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function openPanel(unit: OrgUnitOut) {
    setSelectedId(unit.id)
    setName(unit.name)
    setKind(unit.kind)
    setManagerId(unit.manager?.id ?? NO_MANAGER)
    setMemberIds(unit.members.map((member) => member.id))
    setParentId(unit.parent_id ?? NO_PARENT)
    setConfirmRemove(false)
  }

  function closePanel() {
    setSelectedId(null)
    setConfirmRemove(false)
  }

  // Parent options for a given unit: every other unit except itself and its own descendants
  // (reparenting under your own subtree would cycle — the backend 409s, but don't offer it).
  function parentOptions(unit: OrgUnitOut | null): SelectOption[] {
    const forbidden = unit ? new Set(subtreeIds(unit)) : new Set<string>()
    const options: SelectOption[] = [{ value: NO_PARENT, label: 'Top level' }]
    for (const { unit: candidate, depth } of flat) {
      if (forbidden.has(candidate.id)) continue
      options.push({ value: candidate.id, label: `${'— '.repeat(depth)}${candidate.name}` })
    }
    return options
  }

  async function handleSave() {
    if (!selected) return
    const trimmed = name.trim()
    if (trimmed.length === 0) return
    setSaving(true)
    try {
      const patch: {
        name?: string
        kind?: string
        parent_id?: string | null
        manager_id?: string | null
      } = {}
      if (trimmed !== selected.name) patch.name = trimmed
      if (kind !== selected.kind) patch.kind = kind
      const nextParent = parentId === NO_PARENT ? null : parentId
      if (nextParent !== (selected.parent_id ?? null)) patch.parent_id = nextParent
      const nextManager = managerId === NO_MANAGER ? null : managerId
      if (nextManager !== (selected.manager?.id ?? null)) patch.manager_id = nextManager
      if (Object.keys(patch).length > 0) {
        await updateUnit.mutateAsync({ unitId: selected.id, data: patch })
      }
      const current = selected.members.map((member) => member.id)
      if (memberIds.length !== current.length || memberIds.some((id) => !current.includes(id))) {
        await setMembers.mutateAsync({ unitId: selected.id, data: { user_ids: memberIds } })
      }
      await refetch()
      closePanel()
    } catch (error) {
      handleMutationError(error, "Couldn't save unit")
    } finally {
      setSaving(false)
    }
  }

  async function handleRemove() {
    if (!selected) return
    try {
      await deleteUnit.mutateAsync({ unitId: selected.id })
      await refetch()
      closePanel()
    } catch (error) {
      // 409 if the unit still has children — surface the backend's message, keep the panel open.
      handleMutationError(error, "Couldn't remove unit")
    }
  }

  function openAdd(parent: string) {
    setAddName('')
    setAddKind('department')
    setAddParentId(parent)
    setAddOpen(true)
  }

  async function handleAdd() {
    const trimmed = addName.trim()
    if (trimmed.length === 0 || createUnit.isPending) return
    try {
      await createUnit.mutateAsync({
        data: { name: trimmed, kind: addKind, parent_id: addParentId === NO_PARENT ? null : addParentId },
      })
      await refetch()
      setAddOpen(false)
    } catch (error) {
      handleMutationError(error, "Couldn't add unit")
    }
  }

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      // Search by unit name, manager, or a member — show every match plus its ancestors so the
      // path to each is visible. Collapse state is ignored while searching.
      const keep = new Set<string>()
      for (const { unit } of flat) {
        const hit =
          unit.name.toLowerCase().includes(q) ||
          (unit.manager?.label ?? '').toLowerCase().includes(q) ||
          unit.members.some((member) => member.label.toLowerCase().includes(q))
        if (!hit) continue
        keep.add(unit.id)
        let parent = unit.parent_id
        while (parent && !keep.has(parent)) {
          keep.add(parent)
          parent = byId.get(parent)?.parent_id ?? null
        }
      }
      return flat.filter(({ unit }) => keep.has(unit.id))
    }
    // Hide a row when any ancestor is collapsed; a collapsed unit still shows (just not its kids).
    const hiddenRoots = new Set<string>()
    return flat.filter(({ unit }) => {
      if (unit.parent_id && hiddenRoots.has(unit.parent_id)) {
        hiddenRoots.add(unit.id)
        return false
      }
      if (collapsed.has(unit.id)) hiddenRoots.add(unit.id)
      return true
    })
  }, [flat, collapsed, query, byId])

  return (
    <PageLayout
      breadcrumb={['Company', 'Org tree']}
      title="Org tree"
      count={flat.length}
      actions={canManage ? <Button onClick={() => openAdd(NO_PARENT)}>New unit</Button> : undefined}
    >
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Find a unit or person"
        className="max-w-sm"
      />
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : flat.length === 0 ? (
          <EmptyState
            title="No org units yet"
            description={canManage ? 'Add a top-level unit to start the tree.' : 'Nothing here yet.'}
            action={canManage ? <Button onClick={() => openAdd(NO_PARENT)}>New unit</Button> : undefined}
          />
        ) : (
          <div role="table" className="w-full">
            <div
              role="row"
              className="grid grid-cols-[1fr_12rem_6rem] gap-3 border-b border-line bg-surface-subtle px-4 py-2 text-label font-bold uppercase text-muted"
            >
              <span role="columnheader">Unit</span>
              <span role="columnheader">Manager</span>
              <span role="columnheader" className="text-right">
                People
              </span>
            </div>
            {visibleRows.map(({ unit, depth }) => {
              const hasChildren = (unit.children?.length ?? 0) > 0
              const isCollapsed = collapsed.has(unit.id)
              return (
                <button
                  key={unit.id}
                  type="button"
                  role="row"
                  aria-selected={unit.id === selectedId}
                  onClick={() => openPanel(unit)}
                  className={`grid w-full grid-cols-[1fr_12rem_6rem] items-center gap-3 border-b px-4 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-line ${
                    unit.id === selectedId
                      ? 'border-accent bg-accent-wash ring-1 ring-inset ring-accent'
                      : 'border-line hover:bg-surface-subtle'
                  }`}
                >
                  <span role="cell" className="flex items-center gap-1 text-body text-ink">
                    <span style={{ width: `${depth * 1.25}rem` }} aria-hidden />
                    {hasChildren ? (
                      <span
                        role="button"
                        aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                        tabIndex={-1}
                        onClick={(event) => {
                          event.stopPropagation()
                          toggle(unit.id)
                        }}
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-3"
                      >
                        <svg
                          viewBox="0 0 16 16"
                          className={`h-3 w-3 transition-transform ${isCollapsed ? '' : 'rotate-90'}`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    ) : (
                      <span className="h-5 w-5 shrink-0" aria-hidden />
                    )}
                    {unit.name}
                    <span className="ml-1 shrink-0 rounded-full bg-surface-3 px-1.5 py-0.5 text-label uppercase text-muted">
                      {kindLabel(unit.kind)}
                    </span>
                  </span>
                  <span role="cell" className="truncate text-small text-muted">
                    {unit.manager?.label ?? '—'}
                  </span>
                  <span role="cell" className="text-right text-small text-muted">
                    {unit.member_count}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <SidePanel
        open={selected !== null}
        onOpenChange={(open) => !open && closePanel()}
        title={selected?.name ?? 'Unit'}
        onConfirm={canManage && !confirmRemove ? () => void handleSave() : undefined}
        bottomActions={
          !selected ? undefined : !canManage ? (
            <div className="flex justify-end">
              <Button onClick={closePanel}>Done</Button>
            </div>
          ) : confirmRemove ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-small text-muted">Remove this unit? Can't be undone.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
                  Cancel
                </Button>
                <Button variant="danger" loading={deleteUnit.isPending} onClick={() => void handleRemove()}>
                  Confirm remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => openAdd(selected.id)}>
                Add sub-unit
              </Button>
              <Button variant="danger-outline" onClick={() => setConfirmRemove(true)}>
                Remove unit
              </Button>
            </div>
          )
        }
      >
        {selected && (
          <div className="flex flex-col gap-6">
            <Field label="Name">
              <Input value={name} onChange={(event) => setName(event.target.value)} disabled={!canManage} />
            </Field>

            <Field label="Kind">
              <Select
                aria-label="Kind"
                options={KIND_OPTIONS}
                value={kind}
                onValueChange={setKind}
                disabled={!canManage}
              />
            </Field>

            <Field label="Manager">
              <Select
                aria-label="Manager"
                options={[{ value: NO_MANAGER, label: '— None —' }, ...userOptions]}
                value={managerId}
                onValueChange={setManagerId}
                disabled={!canManage}
              />
            </Field>

            <Field label="People" help="A person belongs to one unit — adding them here moves them off any other.">
              {canManage ? (
                <TagInput
                  aria-label="People"
                  value={memberIds
                    .map((id) => idToEmail.get(id))
                    .filter((email): email is string => email !== undefined)}
                  onChange={(emails) =>
                    setMemberIds(
                      emails.map((email) => emailToId.get(email)).filter((id): id is string => id !== undefined),
                    )
                  }
                  suggestions={userEmails}
                  placeholder="Add a person"
                />
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selected.members.length > 0 ? (
                    selected.members.map((member) => (
                      <span
                        key={member.id}
                        className="inline-flex rounded-full bg-accent-tint px-2 py-0.5 text-small text-accent-ink"
                      >
                        {member.label}
                      </span>
                    ))
                  ) : (
                    <span className="text-small text-muted">—</span>
                  )}
                </div>
              )}
            </Field>

            <Field label="Part of">
              <Select
                aria-label="Part of"
                options={parentOptions(selected)}
                value={parentId}
                onValueChange={setParentId}
                disabled={!canManage}
              />
            </Field>

            {canManage && (
              <div className="flex items-center justify-end gap-2">
                <Button variant="secondary" onClick={closePanel}>
                  Discard
                </Button>
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={name.trim().length === 0}
                  onClick={() => void handleSave()}
                >
                  Save
                </Button>
              </div>
            )}
          </div>
        )}
      </SidePanel>

      <SidePanel
        open={addOpen}
        onOpenChange={setAddOpen}
        title="New unit"
        onConfirm={() => void handleAdd()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setAddOpen(false)}
            onPrimary={() => void handleAdd()}
            primaryLoading={createUnit.isPending}
            primaryDisabled={addName.trim().length === 0}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Name">
            <Input value={addName} onChange={(event) => setAddName(event.target.value)} autoFocus />
          </Field>
          <Field label="Kind">
            <Select aria-label="Kind" options={KIND_OPTIONS} value={addKind} onValueChange={setAddKind} />
          </Field>
          <Field label="Part of">
            <Select
              aria-label="Part of"
              options={parentOptions(null)}
              value={addParentId}
              onValueChange={setAddParentId}
            />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

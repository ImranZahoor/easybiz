import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import {
  Alert,
  Button,
  Checkbox,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  PermissionMatrix,
  Select,
  SidePanel,
} from '@easybiz/ui'
import { ApiError, type RoleDetailOut, type RoleUpdateIn } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  buildMatrix,
  deriveColumns,
  ownCodesFromState,
  roleSubtitle,
  useCloneRole,
  useDeleteRole,
  usePermissionCatalog,
  useRole,
  useRoleDetails,
  useRoles,
  useUpdateRole,
} from './roleAdmin'

// Sentinel for "no parent" in the Inherits-from Select — mirrors the Users screen's
// ALL_ROLES_VALUE convention (Radix Select items tolerate an empty string value here).
const NONE_VALUE = ''

/**
 * Tenant Roles: a left list (name + "System · locked" / "Inherits {parent} · N permissions" /
 * "N permissions" subtitle) and a right editor — Description, Inherits-from, and the
 * PermissionMatrix (own/inherited/blank cells, read-only for the system role) — with Clone and
 * Delete header actions and a bottom unsaved-change bar (Discard / Save).
 */
export function Roles() {
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  // The nav entry + this screen are reachable with only `core.role.read`, but every mutation
  // (PATCH/clone/delete) needs `core.role.manage`. Without it the viewer sees roles + the matrix
  // read-only, and no edit affordance is enabled — so no mutation can 403.
  const canManage = hasPermission('core.role.manage')
  const rolesQuery = useRoles()
  const catalogQuery = usePermissionCatalog()
  const updateRole = useUpdateRole()
  const cloneRole = useCloneRole()
  const deleteRole = useDeleteRole()

  const roles = rolesQuery.data ?? []
  const roleIds = useMemo(() => roles.map((r) => r.id), [roles])
  const detailQueries = useRoleDetails(roleIds)

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null)
  const roleQuery = useRole(selectedRoleId)
  const role = roleQuery.data ?? null

  const [descriptionInput, setDescriptionInput] = useState('')
  const [loadedDescription, setLoadedDescription] = useState('')
  const [parentInput, setParentInput] = useState(NONE_VALUE)
  const [loadedParent, setLoadedParent] = useState(NONE_VALUE)
  const [toggles, setToggles] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)

  // The matrix defaults to only the modules this role actually has permissions in (so a role doesn't
  // read as "has everything"); toggling on reveals the full grantable catalog for adding permissions.
  const [showAllModules, setShowAllModules] = useState(false)
  const [cloneOpen, setCloneOpen] = useState(false)
  const [cloneName, setCloneName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Re-seed the editable fields whenever the selected role (or its data, e.g. after a save)
  // changes — mirrors the Users screen's attributes effect.
  useEffect(() => {
    if (!role) {
      setDescriptionInput('')
      setLoadedDescription('')
      setParentInput(NONE_VALUE)
      setLoadedParent(NONE_VALUE)
      setToggles({})
      return
    }
    setDescriptionInput(role.description)
    setLoadedDescription(role.description)
    setParentInput(role.parent ?? NONE_VALUE)
    setLoadedParent(role.parent ?? NONE_VALUE)
    setToggles({})
    setShowAllModules(false)  // each role opens showing only the modules it grants
  }, [role])

  function selectRole(id: string) {
    setSelectedRoleId(id)
    setConfirmDelete(false)
    setDeleteError(null)
  }

  function handleCellChange(resourceCode: string, action: string, checked: boolean) {
    if (!role || role.is_system || !canManage) return
    const code = `${resourceCode}.${action}`
    const baseline = role.permissions.includes(code)
    setToggles((prev) => {
      const next = { ...prev }
      if (checked === baseline) delete next[code]
      else next[code] = checked
      return next
    })
  }

  function handleDiscard() {
    if (!role) return
    setDescriptionInput(role.description)
    setParentInput(role.parent ?? NONE_VALUE)
    setToggles({})
  }

  /**
   * The PATCH body carries ONLY the fields that actually changed from the loaded role. The
   * backend re-validates grantability over the whole `permissions` set and the `parent` on
   * every save, so sending an unchanged permission set would spuriously 422 an admin who's
   * only editing the description of a role that holds a permission they don't personally carry.
   * A system role is description-only (the backend rejects anything else).
   */
  function buildPatchBody(current: RoleDetailOut): RoleUpdateIn {
    if (current.is_system) return { description: descriptionInput }
    const data: RoleUpdateIn = {}
    if (descriptionInput !== current.description) data.description = descriptionInput
    // `toggles` holds only codes whose desired state differs from the loaded own set (see
    // `handleCellChange`), so a non-empty map is exactly "the own permissions changed".
    if (Object.keys(toggles).length > 0) {
      data.permissions = Array.from(ownCodesFromState(current.permissions, toggles))
    }
    const nextParent = parentInput === NONE_VALUE ? null : parentInput
    if (nextParent !== (current.parent ?? null)) data.parent = nextParent
    return data
  }

  async function handleSave() {
    if (!role) return
    const data = buildPatchBody(role)
    // Nothing changed — no-op rather than a pointless round-trip (and the re-validation it triggers).
    if (Object.keys(data).length === 0) return

    setSaving(true)
    try {
      await updateRole.mutateAsync({ roleId: role.id, data })
    } catch (error) {
      // Panel stays open (e.g. a 422 cycle/escalation) so the admin can fix and retry.
      handleMutationError(error, "Couldn't save role")
      setSaving(false)
      return
    }

    // The mutation resolved — the save succeeded. Commit the success state deterministically
    // (clear the unsaved-change bar without waiting on the role-identity effect) and only then
    // refetch. A refetch failure must never be reported as "Couldn't save role".
    setLoadedDescription(descriptionInput)
    setLoadedParent(parentInput)
    setToggles({})
    setSaving(false)
    try {
      await Promise.all([rolesQuery.refetch(), roleQuery.refetch()])
    } catch {
      // The PATCH already landed; a stale list/detail is the worst case, not a failed save.
    }
  }

  function openClone() {
    if (!role) return
    setCloneName(`${role.name} copy`)
    setCloneOpen(true)
  }

  async function handleClone() {
    if (!role || cloneName.trim().length === 0) return
    try {
      const cloned = await cloneRole.mutateAsync({ roleId: role.id, data: { name: cloneName.trim() } })
      await rolesQuery.refetch()
      setCloneOpen(false)
      setSelectedRoleId(cloned.id)
    } catch (error) {
      handleMutationError(error, "Couldn't clone role")
    }
  }

  async function handleDelete(force: boolean) {
    if (!role) return
    try {
      await deleteRole.mutateAsync({ roleId: role.id, params: force ? { force: true } : undefined })
      setConfirmDelete(false)
      setDeleteError(null)
      setSelectedRoleId(null)
      await rolesQuery.refetch()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setDeleteError(error.detail)
        return
      }
      handleMutationError(error, "Couldn't delete role")
    }
  }

  const dirtyCodes = useMemo(() => new Set(Object.keys(toggles)), [toggles])
  const descriptionDirty = descriptionInput !== loadedDescription
  const parentDirty = role !== null && !role.is_system && parentInput !== loadedParent
  const unsavedCount = dirtyCodes.size + (descriptionDirty ? 1 : 0) + (parentDirty ? 1 : 0)
  const isDirty = unsavedCount > 0

  const columns = catalogQuery.data ? deriveColumns(catalogQuery.data) : []
  const groups = catalogQuery.data && role ? buildMatrix(catalogQuery.data, role, toggles) : []
  // A module group is "granted" if any of its cells is checked (own or inherited).
  const grantedGroups = useMemo(
    () => groups.filter((g) => g.resources.some((r) => Object.values(r.cells).some((c) => c?.checked))),
    [groups],
  )
  // A wildcard/system role (owner, permissions ['*']) grants everything but the matrix can't match '*'
  // to individual codes, so always show the full catalog for it rather than "no permissions".
  const grantsEverything =
    role !== null && (role.is_system || role.permissions.includes('*') || role.effective_permissions.includes('*'))
  const visibleGroups = showAllModules || grantsEverything ? groups : grantedGroups

  const parentOptions = [
    { value: NONE_VALUE, label: 'None' },
    ...roles.filter((r) => r.id !== role?.id).map((r) => ({ value: r.name, label: r.name })),
  ]

  return (
    <PageLayout breadcrumb={['Company', 'Roles']} title="Roles" count={roles.length}>
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <div className="flex w-full flex-col gap-1 rounded-lg border border-line bg-surface p-3 lg:w-64 lg:shrink-0">
          {roles.map((r, index) => (
            <button
              key={r.id}
              type="button"
              onClick={() => selectRole(r.id)}
              className={
                r.id === selectedRoleId
                  ? 'flex flex-col items-start gap-0.5 rounded-md bg-accent-tint px-3 py-2 text-left text-accent-ink'
                  : 'flex flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left text-ink hover:bg-surface-subtle'
              }
            >
              <span className="text-body font-bold">{r.name}</span>
              <span className="text-small text-muted">{roleSubtitle(r, detailQueries[index]?.data)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-6">
          {role ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-panel-title font-bold text-ink">{role.name}</h2>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={openClone}>
                      Clone
                    </Button>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      disabled={role.is_system}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </div>

              {deleteError !== null && (
                <Alert variant="warn" title={deleteError}>
                  <div className="flex flex-col gap-3">
                    <p>This role is still assigned — deleting it anyway removes it from those users.</p>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setDeleteError(null)}>
                        Cancel
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => void handleDelete(true)}>
                        Delete anyway
                      </Button>
                    </div>
                  </div>
                </Alert>
              )}

              {confirmDelete && deleteError === null && (
                <Alert variant="warn" title="Delete this role?">
                  <div className="flex flex-col gap-3">
                    <p>This can't be undone.</p>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
                        Cancel
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={deleteRole.isPending}
                        onClick={() => void handleDelete(false)}
                      >
                        Confirm delete
                      </Button>
                    </div>
                  </div>
                </Alert>
              )}

              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <Field label="Description" className="flex-1">
                  <Input
                    value={descriptionInput}
                    onChange={(event) => setDescriptionInput(event.target.value)}
                    disabled={!canManage}
                  />
                </Field>

                <Field label="Inherits from" className="sm:w-56">
                  <Select
                    aria-label="Inherits from"
                    options={parentOptions}
                    value={parentInput}
                    onValueChange={setParentInput}
                    disabled={role.is_system || !canManage}
                    className="w-full"
                  />
                </Field>
              </div>

              {!grantsEverything && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-small text-muted">
                    {showAllModules
                      ? 'Showing all modules — check a box to grant a permission'
                      : `Showing the ${grantedGroups.length} module${grantedGroups.length === 1 ? '' : 's'} this role has permissions in`}
                  </span>
                  <Checkbox
                    label="Show all modules"
                    checked={showAllModules}
                    onCheckedChange={(c) => setShowAllModules(c === true)}
                  />
                </div>
              )}

              {visibleGroups.length === 0 ? (
                <p className="text-body text-muted">
                  This role has no permissions. Turn on “Show all modules” to grant some.
                </p>
              ) : (
                <PermissionMatrix
                  groups={visibleGroups}
                  actions={columns}
                  onChange={handleCellChange}
                  readOnly={role.is_system || !canManage}
                />
              )}

              {isDirty && canManage && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-ink px-4 py-3 text-on-ink">
                  <span className="text-body">
                    {unsavedCount} unsaved change{unsavedCount === 1 ? '' : 's'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={handleDiscard}>
                      Discard
                    </Button>
                    <Button variant="primary" size="sm" loading={saving} onClick={() => void handleSave()}>
                      Save
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-body text-muted">Select a role to view its permissions.</p>
          )}
        </div>
      </div>

      <SidePanel
        open={cloneOpen}
        onOpenChange={setCloneOpen}
        title="Clone role"
        onConfirm={() => void handleClone()}
        footer={
          <DialogFooter
            primaryLabel="Clone"
            onCancel={() => setCloneOpen(false)}
            onPrimary={() => void handleClone()}
            primaryLoading={cloneRole.isPending}
            primaryDisabled={cloneName.trim().length === 0}
          />
        }
      >
        <Field label="New role name">
          <Input value={cloneName} onChange={(event) => setCloneName(event.target.value)} />
        </Field>
      </SidePanel>
    </PageLayout>
  )
}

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
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type UserOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import {
  APPROVAL_LIMIT_KEY,
  useDeleteUser,
  usePutUserAttributes,
  useRoles,
  useSetUserRoles,
  useUserAttributes,
  useUsers,
} from './userAdmin'

const ALL_ROLES_VALUE = ''

interface ErrorToastState {
  title: string
  description?: string
}

/**
 * Tenant Users: list (email + role chips, filterable by email search and a Role select) and
 * a right SidePanel to edit a user's roles, their `approval_limit` ABAC attribute (gated on
 * `core.policy.manage`), and remove the user. "Add user" is Task 5 and intentionally omitted.
 */
export function Users() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { data: usersData, isLoading, refetch } = useUsers()
  const { data: rolesData } = useRoles()
  const setUserRoles = useSetUserRoles()
  const deleteUser = useDeleteUser()
  const putUserAttributes = usePutUserAttributes()

  const canManageRoles = hasPermission('core.user.manage')
  const canManagePolicy = hasPermission('core.policy.manage')

  const users = usersData ?? []
  const roles = rolesData ?? []

  const [roleFilter, setRoleFilter] = useState(ALL_ROLES_VALUE)
  const [panelUserId, setPanelUserId] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [checkedRoles, setCheckedRoles] = useState<Set<string>>(new Set())
  const [existingAttributes, setExistingAttributes] = useState<Record<string, unknown>>({})
  const [approvalLimitInput, setApprovalLimitInput] = useState('')
  // The approval_limit as it was loaded from the GET (same normalized string form as the
  // input), so Save can tell whether the field actually changed and skip the attribute PUT.
  const [loadedApprovalLimit, setLoadedApprovalLimit] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorToast, setErrorToast] = useState<ErrorToastState | null>(null)

  const panelUser = users.find((user) => user.id === panelUserId) ?? null
  const attributesQuery = useUserAttributes(panelUserId, panelOpen && canManagePolicy)

  // Attributes arrive asynchronously (a real fetch, unlike the roles already on `panelUser`) —
  // sync the editable fields once the GET resolves rather than in the row-click handler.
  useEffect(() => {
    if (!panelOpen) return
    const attrs = attributesQuery.data?.attributes
    if (attrs === undefined) return
    setExistingAttributes(attrs)
    const limit = attrs[APPROVAL_LIMIT_KEY]
    const normalized = limit === undefined || limit === null ? '' : String(limit)
    setApprovalLimitInput(normalized)
    setLoadedApprovalLimit(normalized)
  }, [panelOpen, attributesQuery.data])

  const filteredUsers = useMemo(
    () => (roleFilter === ALL_ROLES_VALUE ? users : users.filter((user) => user.roles.includes(roleFilter))),
    [users, roleFilter],
  )

  const roleOptions = useMemo(
    () => [{ value: ALL_ROLES_VALUE, label: 'All' }, ...roles.map((role) => ({ value: role.name, label: role.name }))],
    [roles],
  )

  /** A 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setErrorToast({ title, description })
  }

  function openPanel(user: UserOut) {
    setPanelUserId(user.id)
    setCheckedRoles(new Set(user.roles))
    setExistingAttributes({})
    setApprovalLimitInput('')
    setLoadedApprovalLimit('')
    setConfirmRemove(false)
    setPanelOpen(true)
  }

  function closePanel() {
    setPanelOpen(false)
    setConfirmRemove(false)
  }

  function toggleRole(roleName: string, checked: boolean) {
    setCheckedRoles((prev) => {
      const next = new Set(prev)
      if (checked) next.add(roleName)
      else next.delete(roleName)
      return next
    })
  }

  async function handleSave() {
    if (!panelUser) return
    // Hard gate (mirrors the typed-confirm pattern): never write attributes before the GET
    // that seeds `existingAttributes`/`loadedApprovalLimit` has resolved. The Save button is
    // also disabled while loading, but Ctrl/Cmd+Enter reaches this path directly, so a PUT
    // built on the still-empty `{}` map (which would delete every other attribute) is blocked
    // here too.
    if (canManagePolicy && attributesQuery.isLoading) return
    setSaving(true)
    try {
      if (canManageRoles) {
        await setUserRoles.mutateAsync({ userId: panelUser.id, data: { roles: Array.from(checkedRoles) } })
      }
      // Only touch attributes when the approval_limit field actually changed — a roles-only
      // save must not PUT at all (a full-map replace would be a pointless round-trip and a
      // data-loss risk). Read-merge-write the FULL loaded map so unrelated attributes survive.
      if (canManagePolicy && approvalLimitInput.trim() !== loadedApprovalLimit) {
        const nextAttributes: Record<string, unknown> = { ...existingAttributes }
        const trimmed = approvalLimitInput.trim()
        if (trimmed === '') {
          delete nextAttributes[APPROVAL_LIMIT_KEY]
        } else {
          const parsed = Number(trimmed)
          nextAttributes[APPROVAL_LIMIT_KEY] = Number.isFinite(parsed) ? parsed : trimmed
        }
        await putUserAttributes.mutateAsync({ userId: panelUser.id, data: { attributes: nextAttributes } })
      }
      await refetch()
      closePanel()
    } catch (error) {
      // Panel stays open so the user can retry.
      handleMutationError(error, "Couldn't save user")
    } finally {
      setSaving(false)
    }
  }

  async function handleRemove() {
    if (!panelUser) return
    try {
      await deleteUser.mutateAsync({ userId: panelUser.id })
      await refetch()
      closePanel()
    } catch (error) {
      // The row stays — a 409 (self-removal or last-owner) is expected, not a crash.
      handleMutationError(error, "Couldn't remove user")
    }
  }

  const columns = useMemo<DataGridColumn<UserOut>[]>(
    () => [
      {
        id: 'email',
        header: 'Email',
        sortable: true,
        sortValue: (user) => user.email,
        filterValue: (user) => user.email,
        filter: 'text',
        cell: (user) => user.email,
      },
      {
        id: 'roles',
        header: 'Roles',
        cell: (user) => (
          <div className="flex flex-wrap items-center gap-1">
            {user.roles.map((role) => (
              <Badge key={role}>{role}</Badge>
            ))}
          </div>
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'Users']} title="Users" count={users.length} />

      <DataGrid
        columns={columns}
        rows={filteredUsers}
        rowKey={(user) => user.id}
        loading={isLoading}
        onRowClick={openPanel}
        searchPlaceholder="Filter by email"
        filters={
          <Select aria-label="Role" options={roleOptions} value={roleFilter} onValueChange={setRoleFilter} className="w-40" />
        }
        emptyLabel="No users yet"
      />

      <SidePanel
        open={panelOpen && panelUser !== null}
        onOpenChange={(open) => !open && closePanel()}
        title={panelUser?.email ?? 'User'}
        onConfirm={() => void handleSave()}
        footer={
          <DialogFooter
            cancelLabel="Discard"
            primaryLabel="Save"
            onCancel={closePanel}
            onPrimary={() => void handleSave()}
            primaryLoading={saving}
            // Block Save until the attributes GET resolves, so a merge never runs on the
            // still-empty `{}` map and silently drops the user's other attributes.
            primaryDisabled={canManagePolicy && attributesQuery.isLoading}
          />
        }
      >
        {panelUser && (
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-2">
              <h2 className="text-label font-bold uppercase text-ink-soft">Roles</h2>
              <div className="flex flex-col gap-2">
                {roles.map((role) => (
                  <Checkbox
                    key={role.id}
                    label={role.is_system ? `${role.name} · System role · locked` : role.name}
                    checked={checkedRoles.has(role.name)}
                    disabled={role.is_system || !canManageRoles}
                    onCheckedChange={(checked) => toggleRole(role.name, checked === true)}
                  />
                ))}
              </div>
            </section>

            {canManagePolicy && (
              <section className="flex flex-col gap-2">
                <h2 className="text-label font-bold uppercase text-ink-soft">Attributes</h2>
                <Field label="Approval limit" help="Hours per entry">
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={approvalLimitInput}
                    onChange={(event) => setApprovalLimitInput(event.target.value)}
                  />
                </Field>
              </section>
            )}

            <section className="flex flex-col gap-2">
              {confirmRemove ? (
                <Alert variant="warn" title="Remove this user?">
                  <div className="flex flex-col gap-3">
                    <p>This can't be undone.</p>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(false)}>
                        Cancel
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={deleteUser.isPending}
                        onClick={() => void handleRemove()}
                      >
                        Confirm remove
                      </Button>
                    </div>
                  </div>
                </Alert>
              ) : (
                <Button variant="danger" size="sm" className="self-start" onClick={() => setConfirmRemove(true)}>
                  Remove user…
                </Button>
              )}
            </section>
          </div>
        )}
      </SidePanel>

      <Toast
        open={errorToast !== null}
        onOpenChange={(open) => !open && setErrorToast(null)}
        variant="warn"
        title={errorToast?.title ?? ''}
        description={errorToast?.description}
      />
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DataGrid,
  Dialog,
  DialogFooter,
  Field,
  Input,
  PageHeader,
  Select,
  SidePanel,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type InviteOut, type UserOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import {
  APPROVAL_LIMIT_KEY,
  formatInviteExpiry,
  useCreateUser,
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
 * Tenant Users: list (email + role chips, filterable by email search and a Role select), a
 * right SidePanel to edit a user's roles, their `approval_limit` ABAC attribute (gated on
 * `core.policy.manage`), and remove the user, plus a centered Add-user Dialog (email-only
 * create via the invite flow — see `handleAddUser`).
 */
export function Users() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { data: usersData, isLoading, refetch } = useUsers()
  const { data: rolesData } = useRoles()
  const setUserRoles = useSetUserRoles()
  const deleteUser = useDeleteUser()
  const putUserAttributes = usePutUserAttributes()
  const createUser = useCreateUser()

  const canManageRoles = hasPermission('core.user.manage')
  const canManagePolicy = hasPermission('core.policy.manage')

  const users = usersData ?? []
  const roles = rolesData ?? []
  const invitableRoles = useMemo(() => roles.filter((role) => !role.is_system), [roles])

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

  const [addOpen, setAddOpen] = useState(false)
  const [addEmail, setAddEmail] = useState('')
  const [addRoles, setAddRoles] = useState<Set<string>>(new Set())
  const [addApprovalLimitInput, setAddApprovalLimitInput] = useState('')
  // null = the form hasn't been submitted successfully yet; set once CreateUser succeeds and
  // the response carries an invite, which then replaces the dialog body with the shown-once link.
  const [addInvite, setAddInvite] = useState<InviteOut | null>(null)
  const [addCopied, setAddCopied] = useState(false)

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

  function openAddDialog() {
    setAddEmail('')
    setAddRoles(new Set())
    setAddApprovalLimitInput('')
    setAddInvite(null)
    setAddCopied(false)
    setAddOpen(true)
  }

  function toggleAddRole(roleName: string, checked: boolean) {
    setAddRoles((prev) => {
      const next = new Set(prev)
      if (checked) next.add(roleName)
      else next.delete(roleName)
      return next
    })
  }

  async function handleAddUser() {
    if (addEmail.trim().length === 0) return
    // Ctrl/Cmd+Enter fires `onConfirm` unconditionally (it bypasses the primary button's
    // disabled/loading state), so a fast double submit could create the same email twice — the
    // second create would hit the existing-user branch and close the dialog, hiding the first
    // (shown-once) invite. Hard-gate re-entry while the create is in flight.
    if (createUser.isPending) return

    // The invite is minted INSIDE CreateUser, so the create's success must be committed to the
    // UI on its own — a later failure (e.g. the approval-limit PUT) must never swallow a
    // shown-once invite or make a successful create look failed.
    let created
    try {
      created = await createUser.mutateAsync({
        data: { email: addEmail.trim(), roles: Array.from(addRoles) },
      })
    } catch (error) {
      // Dialog stays open on failure so the admin can retry.
      handleMutationError(error, "Couldn't add user")
      return
    }

    await refetch()
    if (created.invite) {
      // Shown once: stay open so the admin can copy it before it's gone for good.
      setAddInvite(created.invite)
    } else {
      setAddOpen(false)
    }

    // The approval-limit set is a best-effort follow-up on the already-created user. A brand-new
    // user has no other attributes yet, so this is a plain map, not a read-merge-write. If it
    // fails, warn — but never report the (successful) invite as failed, nor hide it.
    const trimmedLimit = addApprovalLimitInput.trim()
    if (canManagePolicy && trimmedLimit !== '') {
      const parsed = Number(trimmedLimit)
      try {
        await putUserAttributes.mutateAsync({
          userId: created.user.id,
          data: { attributes: { [APPROVAL_LIMIT_KEY]: Number.isFinite(parsed) ? parsed : trimmedLimit } },
        })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          navigate('/login')
          return
        }
        setErrorToast({
          title: 'User invited, but the approval limit couldn’t be set',
          description: 'Open the user to set it again.',
        })
      }
    }
  }

  async function handleCopyAddInvite(url: string) {
    // Clipboard can reject (denied / insecure context) — fall back to the field's select-on-focus.
    try {
      await navigator.clipboard.writeText(url)
      setAddCopied(true)
    } catch {
      setAddCopied(false)
    }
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
      <PageHeader
        breadcrumb={['Company', 'Users']}
        title="Users"
        count={users.length}
        actions={<Button onClick={openAddDialog}>Add user</Button>}
      />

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

      <Dialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add user"
        onConfirm={addInvite === null ? () => void handleAddUser() : undefined}
        footer={
          addInvite === null ? (
            <DialogFooter
              primaryLabel="Add user"
              onCancel={() => setAddOpen(false)}
              onPrimary={() => void handleAddUser()}
              primaryLoading={createUser.isPending || putUserAttributes.isPending}
              primaryDisabled={addEmail.trim().length === 0}
            />
          ) : (
            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button onClick={() => setAddOpen(false)}>Done</Button>
            </div>
          )
        }
      >
        {addInvite === null ? (
          <div className="flex flex-col gap-4">
            <Field label="Work email">
              <Input
                type="email"
                value={addEmail}
                onChange={(event) => setAddEmail(event.target.value)}
              />
            </Field>
            <section className="flex flex-col gap-2">
              <h2 className="text-label font-bold uppercase text-ink-soft">Roles</h2>
              <div className="flex flex-col gap-2">
                {invitableRoles.map((role) => (
                  <Checkbox
                    key={role.id}
                    label={role.name}
                    checked={addRoles.has(role.name)}
                    onCheckedChange={(checked) => toggleAddRole(role.name, checked === true)}
                  />
                ))}
              </div>
            </section>
            {canManagePolicy && (
              <Field label="Approval limit" help="Hours per entry">
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={addApprovalLimitInput}
                  onChange={(event) => setAddApprovalLimitInput(event.target.value)}
                />
              </Field>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Alert variant="info" title="User added">
              Send this link so they can set their password — it won't be shown again.
            </Alert>
            <Field label="Invite link">
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={addInvite.url}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button variant="secondary" onClick={() => void handleCopyAddInvite(addInvite.url)}>
                  {addCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </Field>
            <p className="text-small text-muted">Expires {formatInviteExpiry(addInvite.expires_at)}</p>
          </div>
        )}
      </Dialog>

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

import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type PermissionGroupOut, type RoleDetailOut, type RoleOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Roles } from './Roles'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useCloneRole,
  useDeleteRole,
  usePermissionCatalog,
  useRole,
  useRoleDetails,
  useRoles,
  useUpdateRole,
} from './roleAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./roleAdmin', async () => {
  const actual = await vi.importActual<typeof import('./roleAdmin')>('./roleAdmin')
  return {
    ...actual,
    useRoles: vi.fn(),
    useRole: vi.fn(),
    useRoleDetails: vi.fn(),
    usePermissionCatalog: vi.fn(),
    useUpdateRole: vi.fn(),
    useCloneRole: vi.fn(),
    useDeleteRole: vi.fn(),
  }
})

const catalog: PermissionGroupOut[] = [
  {
    module: 'core',
    permissions: [
      { code: 'core.user.read', description: 'See users' },
      { code: 'core.user.create', description: 'Add users' },
      { code: 'core.role.read', description: 'See roles' },
      { code: 'core.role.manage', description: 'Manage roles' },
    ],
  },
  {
    module: 'hr',
    permissions: [{ code: 'hr.employee.read', description: 'See employees' }],
  },
]

const ownerRole: RoleOut = { id: 'role-owner', name: 'owner', description: 'Owner', is_system: true, permissions: ['*'] }
const adminRole: RoleOut = { id: 'role-admin', name: 'admin', description: 'Admin', is_system: false, permissions: ['core.role.manage'] }
const employeeRole: RoleOut = { id: 'role-employee', name: 'employee', description: 'Employee', is_system: false, permissions: ['core.user.read'] }

const ownerDetail: RoleDetailOut = {
  id: 'role-owner',
  name: 'owner',
  description: 'Owner',
  is_system: true,
  parent: null,
  permissions: ['*'],
  effective_permissions: ['*'],
}

const adminDetail: RoleDetailOut = {
  id: 'role-admin',
  name: 'admin',
  description: 'Admin',
  is_system: false,
  parent: 'employee',
  permissions: ['core.role.manage'],
  effective_permissions: ['core.role.manage', 'core.user.read'],
}

const employeeDetail: RoleDetailOut = {
  id: 'role-employee',
  name: 'employee',
  description: 'Employee',
  is_system: false,
  parent: null,
  permissions: ['core.user.read'],
  effective_permissions: ['core.user.read'],
}

function mockRoles(roles: RoleOut[]) {
  vi.mocked(useRoles).mockReturnValue({
    data: roles,
    refetch: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof useRoles>)
}

/** `useRole` only returns `detail` once its id is actually selected — mirrors the real hook,
 *  which is `undefined` until the matching row is clicked (so the editor doesn't pre-render). */
function mockRole(detail: RoleDetailOut, refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRole).mockImplementation(
    (roleId: string | null) =>
      ({ data: roleId === detail.id ? detail : undefined, refetch }) as unknown as ReturnType<typeof useRole>,
  )
  return refetch
}

function mockRoleDetails(details: Record<string, RoleDetailOut>) {
  vi.mocked(useRoleDetails).mockImplementation(
    (roleIds: string[]) => roleIds.map((id) => ({ data: details[id] })) as unknown as ReturnType<typeof useRoleDetails>,
  )
}

function mockCatalog() {
  vi.mocked(usePermissionCatalog).mockReturnValue({ data: catalog } as unknown as ReturnType<typeof usePermissionCatalog>)
}

function mockUpdateRole(mutateAsync = vi.fn().mockResolvedValue(adminRole)) {
  vi.mocked(useUpdateRole).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useUpdateRole>)
  return mutateAsync
}

function mockCloneRole(mutateAsync = vi.fn().mockResolvedValue({ ...adminRole, id: 'role-clone', name: 'admin copy' })) {
  vi.mocked(useCloneRole).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCloneRole>)
  return mutateAsync
}

function mockDeleteRole(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDeleteRole).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useDeleteRole>)
  return mutateAsync
}

/** Default auth grants `core.role.manage`; a read-only viewer test passes a narrower `hasPermission`. */
function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(['core.role.manage']),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockDefaults() {
  mockAuth()
  mockRoles([ownerRole, adminRole, employeeRole])
  mockRoleDetails({ 'role-owner': ownerDetail, 'role-admin': adminDetail, 'role-employee': employeeDetail })
  vi.mocked(useRole).mockReturnValue({ data: undefined, refetch: vi.fn() } as unknown as ReturnType<typeof useRole>)
  mockCatalog()
  mockUpdateRole()
  mockCloneRole()
  mockDeleteRole()
}

function renderRoles() {
  return render(
    <ToastProvider>
      <Roles />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Roles', () => {
  it('lists roles with the correct subtitles', () => {
    mockDefaults()

    renderRoles()

    expect(screen.getByText('owner')).toBeInTheDocument()
    expect(screen.getByText('System · locked')).toBeInTheDocument()
    expect(screen.getByText('admin')).toBeInTheDocument()
    expect(screen.getByText('Inherits employee · 2 permissions')).toBeInTheDocument()
    expect(screen.getByText('employee')).toBeInTheDocument()
    expect(screen.getByText('1 permission')).toBeInTheDocument()
  })

  it('selecting a role renders its permission matrix', async () => {
    mockDefaults()
    mockRole(adminDetail)

    renderRoles()
    await userEvent.click(screen.getByText('admin'))

    expect(screen.getByText('core')).toBeInTheDocument() // the module group's header label
    expect(screen.getByText('core.role')).toBeInTheDocument()
    expect(screen.getByText('core.user')).toBeInTheDocument()
  })

  it('shows only the modules a role has permissions in by default, and "Show all modules" reveals the rest', async () => {
    mockDefaults()
    mockRole(adminDetail) // admin only has core.* permissions, none in hr

    renderRoles()
    await userEvent.click(screen.getByText('admin'))

    expect(screen.getByText('core')).toBeInTheDocument()
    expect(screen.queryByText('hr')).not.toBeInTheDocument() // the empty hr module is hidden

    await userEvent.click(screen.getByRole('checkbox', { name: 'Show all modules' }))
    expect(screen.getByText('hr')).toBeInTheDocument() // now the full catalog is shown for granting
  })

  it('toggling an OWN cell shows the unsaved bar and Save PATCHes exactly the own codes', async () => {
    mockDefaults()
    mockRole(adminDetail)
    const updateMutate = mockUpdateRole()

    renderRoles()
    await userEvent.click(screen.getByText('admin'))

    // core.user.create is own-eligible (exists in the catalog, not inherited) — toggle it on.
    await userEvent.click(screen.getByRole('checkbox', { name: 'core.user create' }))

    expect(screen.getByText('1 unsaved change')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    const call = updateMutate.mock.calls[0]![0] as {
      roleId: string
      data: { description?: string; permissions?: string[]; parent?: string | null }
    }
    expect(call.roleId).toBe('role-admin')
    expect([...(call.data.permissions ?? [])].sort()).toEqual(['core.role.manage', 'core.user.create'])
    // core.user.read is inherited — never sent as an own code.
    expect(call.data.permissions).not.toContain('core.user.read')
    // A permissions-only change sends ONLY permissions — unchanged description/parent are omitted,
    // so the backend never re-validates the parent or an unchanged field (avoids a spurious 422).
    expect('description' in call.data).toBe(false)
    expect('parent' in call.data).toBe(false)
  })

  it('an inherited cell is disabled and cannot be toggled', async () => {
    mockDefaults()
    mockRole(adminDetail)

    renderRoles()
    await userEvent.click(screen.getByText('admin'))

    const inheritedCheckbox = screen.getByRole('checkbox', { name: 'core.user read' })
    expect(inheritedCheckbox).toBeDisabled()
    expect(inheritedCheckbox).toBeChecked()
  })

  it('a system role has a read-only matrix and Save sends only {description}', async () => {
    mockDefaults()
    mockRole(ownerDetail)
    const updateMutate = mockUpdateRole()

    renderRoles()
    await userEvent.click(screen.getByText('owner'))

    // owner is a system (wildcard) role — no view toggle — so every checkbox is a read-only cell.
    expect(screen.queryAllByRole('checkbox').every((checkbox) => checkbox.hasAttribute('disabled'))).toBe(true)

    const descriptionInput = screen.getByLabelText('Description')
    await userEvent.type(descriptionInput, '!')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    const call = updateMutate.mock.calls[0]![0] as { roleId: string; data: Record<string, unknown> }
    expect(call.roleId).toBe('role-owner')
    expect(call.data).toEqual({ description: 'Owner!' })
  })

  it('a system role disables the Delete action', async () => {
    mockDefaults()
    mockRole(ownerDetail)

    renderRoles()
    await userEvent.click(screen.getByText('owner'))

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  })

  it('changing Inherits-from PATCHes parent', async () => {
    mockDefaults()
    mockRole(employeeDetail)
    const updateMutate = mockUpdateRole()

    renderRoles()
    await userEvent.click(screen.getByText('employee'))

    await userEvent.click(screen.getByRole('combobox', { name: 'Inherits from' }))
    await userEvent.click(screen.getByRole('option', { name: 'admin' }))

    expect(screen.getByText('1 unsaved change')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    const call = updateMutate.mock.calls[0]![0] as { data: { parent?: string | null; permissions?: string[] } }
    expect(call.data.parent).toBe('admin')
    // A parent-only change carries parent but NOT the (unchanged) permission set.
    expect('permissions' in call.data).toBe(false)
  })

  it('a description-only change PATCHes exactly {description} — no permissions, no parent', async () => {
    mockDefaults()
    mockRole(adminDetail)
    const updateMutate = mockUpdateRole()

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.type(screen.getByLabelText('Description'), '!')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    const call = updateMutate.mock.calls[0]![0] as { roleId: string; data: Record<string, unknown> }
    expect(call.roleId).toBe('role-admin')
    expect(call.data).toEqual({ description: 'Admin!' })
  })

  it('clears the unsaved-change bar after a successful Save', async () => {
    mockDefaults()
    mockRole(adminDetail)
    mockUpdateRole()

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.type(screen.getByLabelText('Description'), '!')
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    // The bar must disappear deterministically from the explicit success-branch reset — the
    // `useRole` mock returns the same data across the refetch, so this can't be the effect re-seeding.
    await waitFor(() => expect(screen.queryByText('1 unsaved change')).not.toBeInTheDocument())
  })

  it('a refetch failure after a successful PATCH is not reported as a save failure', async () => {
    mockDefaults()
    // The mutation resolves (the save landed), but the follow-up list refetch rejects.
    mockUpdateRole(vi.fn().mockResolvedValue(adminRole))
    const rejectingRefetch = vi.fn().mockRejectedValue(new Error('network blip'))
    vi.mocked(useRoles).mockReturnValue({
      data: [ownerRole, adminRole, employeeRole],
      refetch: rejectingRefetch,
    } as unknown as ReturnType<typeof useRoles>)
    mockRole(adminDetail, rejectingRefetch)

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.type(screen.getByLabelText('Description'), '!')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    // The success-state reset still runs, and no "Couldn't save role" toast ever appears.
    await waitFor(() => expect(screen.queryByText('1 unsaved change')).not.toBeInTheDocument())
    expect(screen.queryByText("Couldn't save role")).not.toBeInTheDocument()
  })

  it('a 422 on save surfaces a toast and keeps the editor open', async () => {
    mockDefaults()
    mockRole(adminDetail)
    mockUpdateRole(vi.fn().mockRejectedValue(new ApiError({ status: 422, code: 'validation', detail: 'would cycle' })))

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.type(screen.getByLabelText('Description'), '!')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('would cycle')).toBeInTheDocument()
    expect(screen.getByLabelText('Description')).toHaveValue('Admin!')
  })

  it('Discard restores the loaded description and permissions', async () => {
    mockDefaults()
    mockRole(adminDetail)

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.type(screen.getByLabelText('Description'), '!')
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(screen.getByLabelText('Description')).toHaveValue('Admin')
    expect(screen.queryByText('1 unsaved change')).not.toBeInTheDocument()
  })

  it('Clone calls CloneRole with the new name', async () => {
    mockDefaults()
    mockRole(adminDetail)
    const cloneMutate = mockCloneRole()

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.click(screen.getByRole('button', { name: 'Clone' }))

    const dialog = screen.getByRole('dialog')
    const nameInput = within(dialog).getByLabelText('New role name')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'admin (copy)')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clone' }))

    await waitFor(() =>
      expect(cloneMutate).toHaveBeenCalledWith({ roleId: 'role-admin', data: { name: 'admin (copy)' } }),
    )
  })

  it('Delete calls DeleteRole, and a 409 surfaces with a force option', async () => {
    mockDefaults()
    mockRole(adminDetail)
    const deleteMutate = mockDeleteRole(
      vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'resource.conflict', detail: 'Still assigned to 2 users' })),
    )

    renderRoles()
    await userEvent.click(screen.getByText('admin'))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() => expect(deleteMutate).toHaveBeenCalledWith({ roleId: 'role-admin', params: undefined }))
    expect(await screen.findByText('Still assigned to 2 users')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Delete anyway' }))
    await waitFor(() =>
      expect(deleteMutate).toHaveBeenLastCalledWith({ roleId: 'role-admin', params: { force: true } }),
    )
  })

  it('a viewer without core.role.manage gets a read-only matrix and no enabled edit control', async () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'core.role.manage') })
    mockRole(adminDetail)

    renderRoles()
    await userEvent.click(screen.getByText('admin'))

    // Matrix read-only: every cell checkbox is disabled (so onChange — hence any dirty state — can't fire).
    // The "Show all modules" view toggle is a non-mutating filter, so it stays enabled — exclude it.
    const viewToggle = screen.getByRole('checkbox', { name: 'Show all modules' })
    expect(screen.getAllByRole('checkbox').filter((c) => c !== viewToggle).every((c) => c.hasAttribute('disabled'))).toBe(true)

    // Description + Inherits-from are locked.
    expect(screen.getByLabelText('Description')).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Inherits from' })).toBeDisabled()

    // No mutation affordance exists at all — Clone/Delete are not rendered, and with no
    // reachable dirty state there is no Save bar.
    expect(screen.queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument()
  })
})

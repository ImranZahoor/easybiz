import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type RoleOut, type UserOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Users } from './Users'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useDeleteUser,
  usePutUserAttributes,
  useRoles,
  useSetUserRoles,
  useUserAttributes,
  useUsers,
} from './userAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./userAdmin', async () => {
  const actual = await vi.importActual<typeof import('./userAdmin')>('./userAdmin')
  return {
    ...actual,
    useUsers: vi.fn(),
    useRoles: vi.fn(),
    useSetUserRoles: vi.fn(),
    useDeleteUser: vi.fn(),
    useUserAttributes: vi.fn(),
    usePutUserAttributes: vi.fn(),
  }
})

const ownerRole: RoleOut = { id: 'role-owner', name: 'owner', description: 'Owner', is_system: true, permissions: ['*'] }
const adminRole: RoleOut = { id: 'role-admin', name: 'admin', description: 'Admin', is_system: false, permissions: [] }
const employeeRole: RoleOut = {
  id: 'role-employee',
  name: 'employee',
  description: 'Employee',
  is_system: false,
  permissions: [],
}

const alice: UserOut = { id: 'user-1', email: 'alice@acme.test', roles: ['owner'] }
const bob: UserOut = { id: 'user-2', email: 'bob@acme.test', roles: ['admin'] }

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', permissions: [], menu: [] },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockUsers(users: UserOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useUsers).mockReturnValue({
    data: users,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useUsers>)
  return refetch
}

function mockRoles(roles: RoleOut[]) {
  vi.mocked(useRoles).mockReturnValue({ data: roles, isLoading: false } as unknown as ReturnType<typeof useRoles>)
}

function mockSetUserRoles(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useSetUserRoles).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useSetUserRoles>)
  return mutateAsync
}

function mockDeleteUser(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDeleteUser).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useDeleteUser>)
  return mutateAsync
}

function mockPutUserAttributes(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(usePutUserAttributes).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof usePutUserAttributes>)
  return mutateAsync
}

function mockUserAttributes(attributes: Record<string, unknown>) {
  vi.mocked(useUserAttributes).mockReturnValue({
    data: { attributes },
    isLoading: false,
  } as unknown as ReturnType<typeof useUserAttributes>)
}

/** The attributes GET still in flight — `data` undefined, `isLoading` true (the race window). */
function mockUserAttributesLoading() {
  vi.mocked(useUserAttributes).mockReturnValue({
    data: undefined,
    isLoading: true,
  } as unknown as ReturnType<typeof useUserAttributes>)
}

/** A full set of default mocks so each test only overrides what it cares about. */
function mockDefaults() {
  mockAuth()
  mockUsers([alice, bob])
  mockRoles([ownerRole, adminRole, employeeRole])
  mockSetUserRoles()
  mockDeleteUser()
  mockPutUserAttributes()
  mockUserAttributes({})
}

// Users renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderUsers() {
  return render(
    <ToastProvider>
      <Users />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Users', () => {
  it('renders a row per user with EMAIL + role chips', () => {
    mockDefaults()

    renderUsers()

    expect(screen.getByText('alice@acme.test')).toBeInTheDocument()
    expect(screen.getByText('bob@acme.test')).toBeInTheDocument()
    expect(screen.getByText('owner')).toBeInTheDocument()
    expect(screen.getByText('admin')).toBeInTheDocument()
  })

  it('narrows rows via the email filter', async () => {
    mockDefaults()

    renderUsers()
    await userEvent.type(screen.getByPlaceholderText('Filter by email'), 'alice')

    expect(screen.getByText('alice@acme.test')).toBeInTheDocument()
    expect(screen.queryByText('bob@acme.test')).not.toBeInTheDocument()
  })

  it('narrows rows via the Role filter', async () => {
    mockDefaults()

    renderUsers()
    await userEvent.click(screen.getByRole('combobox', { name: 'Role' }))
    await userEvent.click(screen.getByRole('option', { name: 'admin' }))

    expect(screen.getByText('bob@acme.test')).toBeInTheDocument()
    expect(screen.queryByText('alice@acme.test')).not.toBeInTheDocument()
  })

  it('opens the edit panel on row click, with role checkboxes reflecting the user and owner locked', async () => {
    mockDefaults()

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))

    const panel = screen.getByRole('dialog')
    expect(within(panel).getByText('alice@acme.test')).toBeInTheDocument()

    const ownerCheckbox = within(panel).getByRole('checkbox', { name: /owner/ })
    expect(ownerCheckbox).toBeDisabled()
    expect(ownerCheckbox).toBeChecked()

    const adminCheckbox = within(panel).getByRole('checkbox', { name: 'admin' })
    expect(adminCheckbox).not.toBeDisabled()
    expect(adminCheckbox).not.toBeChecked()
  })

  it('Save calls SetUserRoles with the checked role names and refetches the list', async () => {
    mockDefaults()
    const setRolesMutate = mockSetUserRoles()
    const refetch = mockUsers([alice, bob])

    renderUsers()
    await userEvent.click(screen.getByText('bob@acme.test'))
    const panel = screen.getByRole('dialog')
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'employee' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(setRolesMutate).toHaveBeenCalled())
    const call = setRolesMutate.mock.calls[0]![0] as { userId: string; data: { roles: string[] } }
    expect(call.userId).toBe('user-2')
    expect([...call.data.roles].sort()).toEqual(['admin', 'employee'])
    expect(refetch).toHaveBeenCalled()
  })

  it('a roles-only change does not touch attributes even when a second attribute exists', async () => {
    mockDefaults()
    const setRolesMutate = mockSetUserRoles()
    const putMutate = mockPutUserAttributes()
    // The user already has attributes (incl. an approval_limit) — a roles-only save must
    // not PUT them back (a full-map replace), or it risks dropping anything not re-sent.
    mockUserAttributes({ approval_limit: 8, other_attr: 'keep-me' })

    renderUsers()
    await userEvent.click(screen.getByText('bob@acme.test'))
    const panel = screen.getByRole('dialog')
    // Wait for the limit field to seed from the GET, then leave it untouched.
    expect(await within(panel).findByLabelText('Approval limit')).toHaveValue(8)
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'employee' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(setRolesMutate).toHaveBeenCalled())
    expect(putMutate).not.toHaveBeenCalled()
  })

  it('does not write attributes while the attributes GET is still in flight (the race)', async () => {
    mockDefaults()
    const setRolesMutate = mockSetUserRoles()
    const putMutate = mockPutUserAttributes()
    // GET not yet resolved — Save must be blocked and the merge must not run on the empty map.
    mockUserAttributesLoading()

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))
    const panel = screen.getByRole('dialog')

    const saveButton = within(panel).getByRole('button', { name: 'Save' })
    expect(saveButton).toBeDisabled()

    // Ctrl+Enter reaches handleSave directly, bypassing the disabled button — the hard
    // early-return must still prevent any write (attributes merged on the empty map would
    // delete the user's other attributes).
    within(panel).getByLabelText('Approval limit').focus()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(putMutate).not.toHaveBeenCalled()
    expect(setRolesMutate).not.toHaveBeenCalled()
  })

  it('hides the approval-limit field without core.policy.manage', async () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'core.policy.manage') })

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))

    expect(screen.queryByLabelText('Approval limit')).not.toBeInTheDocument()
  })

  it('shows the approval-limit field with core.policy.manage', async () => {
    mockDefaults()
    mockUserAttributes({ approval_limit: 8 })

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))

    expect(await screen.findByLabelText('Approval limit')).toHaveValue(8)
  })

  it('read-merge-writes approval_limit, preserving a second pre-existing attribute', async () => {
    mockDefaults()
    const putMutate = mockPutUserAttributes()
    mockUserAttributes({ other_attr: 'keep-me' })

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))

    const input = await screen.findByLabelText('Approval limit')
    await userEvent.type(input, '8')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(putMutate).toHaveBeenCalledWith({
        userId: 'user-1',
        data: { attributes: { other_attr: 'keep-me', approval_limit: 8 } },
      }),
    )
  })

  it('clearing approval_limit removes just that key, keeping other attributes', async () => {
    mockDefaults()
    const putMutate = mockPutUserAttributes()
    mockUserAttributes({ approval_limit: 8, other_attr: 'keep-me' })

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))

    const input = await screen.findByLabelText('Approval limit')
    expect(input).toHaveValue(8)
    await userEvent.clear(input)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(putMutate).toHaveBeenCalledWith({
        userId: 'user-1',
        data: { attributes: { other_attr: 'keep-me' } },
      }),
    )
  })

  it('Remove user calls DeleteUser', async () => {
    mockDefaults()
    const deleteMutate = mockDeleteUser()

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))
    await userEvent.click(screen.getByRole('button', { name: 'Remove user…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))

    await waitFor(() => expect(deleteMutate).toHaveBeenCalledWith({ userId: 'user-1' }))
  })

  it('a 409 on remove shows an error toast and keeps the row', async () => {
    mockDefaults()
    mockDeleteUser(
      vi.fn().mockRejectedValue(
        new ApiError({ status: 409, code: 'resource.conflict', detail: "Can't remove the last owner" }),
      ),
    )

    renderUsers()
    await userEvent.click(screen.getByText('alice@acme.test'))
    await userEvent.click(screen.getByRole('button', { name: 'Remove user…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))

    expect(await screen.findByText("Can't remove the last owner")).toBeInTheDocument()
    // The row (and the still-open panel's title) both show the email — no optimistic removal.
    expect(screen.getAllByText('alice@acme.test').length).toBeGreaterThan(0)
  })
})

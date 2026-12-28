import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OrgUnitOut, type UserOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { OrgTree } from './OrgTree'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useCreateOrgUnit,
  useDeleteOrgUnit,
  useOrgUnits,
  useSetOrgUnitMembers,
  useTenantUsers,
  useUpdateOrgUnit,
} from './orgAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./orgAdmin', async () => {
  const actual = await vi.importActual<typeof import('./orgAdmin')>('./orgAdmin')
  return {
    ...actual,
    useOrgUnits: vi.fn(),
    useTenantUsers: vi.fn(),
    useCreateOrgUnit: vi.fn(),
    useUpdateOrgUnit: vi.fn(),
    useDeleteOrgUnit: vi.fn(),
    useSetOrgUnitMembers: vi.fn(),
  }
})

const alice: UserOut = { id: 'user-1', email: 'alice@acme.test', roles: [] }
const bob: UserOut = { id: 'user-2', email: 'bob@acme.test', roles: [] }

const sales: OrgUnitOut = {
  id: 'u-sales',
  name: 'Sales',
  kind: 'department',
  parent_id: 'u-root',
  manager: null,
  member_count: 0,
  members: [],
  children: [],
}
const root: OrgUnitOut = {
  id: 'u-root',
  name: 'Acme',
  kind: 'company',
  parent_id: null,
  manager: { id: 'user-1', label: 'alice@acme.test' },
  member_count: 1,
  members: [{ id: 'user-1', label: 'alice@acme.test' }],
  children: [sales],
}

function mockAuth(canManage = true) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(canManage),
  } as unknown as AuthContextValue)
}

function mockTree(units: OrgUnitOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useOrgUnits).mockReturnValue({
    data: units,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useOrgUnits>)
  return refetch
}

function mockUsers(users: UserOut[]) {
  vi.mocked(useTenantUsers).mockReturnValue({ data: users } as unknown as ReturnType<typeof useTenantUsers>)
}

function mockMutation<T>(hook: T, mutateAsync = vi.fn().mockResolvedValue({})) {
  vi.mocked(hook as unknown as () => unknown).mockReturnValue({
    mutateAsync,
    isPending: false,
  })
  return mutateAsync
}

function mockDefaults() {
  mockAuth(true)
  mockTree([root])
  mockUsers([alice, bob])
  mockMutation(useCreateOrgUnit)
  mockMutation(useUpdateOrgUnit)
  mockMutation(useDeleteOrgUnit)
  mockMutation(useSetOrgUnitMembers)
}

function renderTree() {
  return render(
    <ToastProvider>
      <OrgTree />
    </ToastProvider>,
  )
}

afterEach(cleanup)

describe('OrgTree', () => {
  it('renders units with their manager and people count', () => {
    mockDefaults()
    renderTree()
    expect(screen.getByText('Acme')).toBeInTheDocument()
    expect(screen.getByText('Sales')).toBeInTheDocument()
    expect(screen.getByText('alice@acme.test')).toBeInTheDocument()
  })

  it('Add unit creates a top-level unit with a kind', async () => {
    mockDefaults()
    const create = mockMutation(useCreateOrgUnit)
    renderTree()

    await userEvent.click(screen.getByRole('button', { name: 'New unit' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Marketing')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0]![0]).toEqual({
      data: { name: 'Marketing', kind: 'department', parent_id: null },
    })
  })

  it('shows each unit kind as a badge in the tree', () => {
    mockDefaults()
    renderTree()
    const table = within(screen.getByRole('table'))
    expect(table.getByText('Company')).toBeInTheDocument() // root's kind
    expect(table.getByText('Department')).toBeInTheDocument() // sales' kind
  })

  it('reparenting a unit via "Part of" PATCHes parent_id', async () => {
    mockDefaults()
    const update = mockMutation(useUpdateOrgUnit)
    renderTree()

    await userEvent.click(screen.getByText('Sales'))
    await userEvent.click(screen.getByRole('combobox', { name: 'Part of' }))
    await userEvent.click(screen.getByRole('option', { name: 'Top level' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0]![0]).toEqual({ unitId: 'u-sales', data: { parent_id: null } })
  })

  it('assigning people PUTs the member list', async () => {
    mockDefaults()
    const setMembers = mockMutation(useSetOrgUnitMembers)
    renderTree()

    await userEvent.click(screen.getByText('Sales'))
    // People is a TagInput: type to search, pick the suggestion to add the chip.
    await userEvent.type(screen.getByRole('combobox', { name: 'People' }), 'bob')
    await userEvent.click(screen.getByRole('option', { name: 'bob@acme.test' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(setMembers).toHaveBeenCalled())
    expect(setMembers.mock.calls[0]![0]).toEqual({ unitId: 'u-sales', data: { user_ids: ['user-2'] } })
  })

  it('Remove unit deletes after confirming', async () => {
    mockDefaults()
    const del = mockMutation(useDeleteOrgUnit)
    renderTree()

    await userEvent.click(screen.getByText('Sales'))
    await userEvent.click(screen.getByRole('button', { name: 'Remove unit' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))

    await waitFor(() => expect(del).toHaveBeenCalled())
    expect(del.mock.calls[0]![0]).toEqual({ unitId: 'u-sales' })
  })

  it('without core.org.manage the view is read-only', async () => {
    mockAuth(false)
    mockTree([root])
    mockUsers([alice, bob])
    mockMutation(useCreateOrgUnit)
    mockMutation(useUpdateOrgUnit)
    mockMutation(useDeleteOrgUnit)
    mockMutation(useSetOrgUnitMembers)
    renderTree()

    expect(screen.queryByRole('button', { name: 'New unit' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('Sales'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Remove unit' })).not.toBeInTheDocument()
  })
})

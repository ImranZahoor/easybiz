import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiError, type AdminCreatedOut, type AdminOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Operators } from './Operators'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'
import { useAddOperator, useInvalidateOperators, useOperators, useRemoveOperator } from './admins'

setupVirtualizerStub()

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./PlatformAuthContext', async () => {
  const actual = await vi.importActual<typeof import('./PlatformAuthContext')>('./PlatformAuthContext')
  return { ...actual, usePlatformAuth: vi.fn() }
})

vi.mock('./admins', async () => {
  const actual = await vi.importActual<typeof import('./admins')>('./admins')
  return {
    ...actual,
    useOperators: vi.fn(),
    useAddOperator: vi.fn(),
    useRemoveOperator: vi.fn(),
    useInvalidateOperators: vi.fn(),
  }
})

const ME: AdminOut = { id: 'p1', email: 'sam@acme.test', name: 'Sam' }
const OTHER: AdminOut = { id: 'p2', email: 'jo@acme.test' }

function mockAuth(overrides: Partial<PlatformAuthContextValue> = {}) {
  vi.mocked(usePlatformAuth).mockReturnValue({
    status: 'authed',
    me: { id: ME.id, email: ME.email },
    login: vi.fn(),
    logout: vi.fn(),
    ...overrides,
  })
}

const refetchMock = vi.fn()

function mockOperators(data: AdminOut[] | undefined, isLoading = false) {
  vi.mocked(useOperators).mockReturnValue({
    data,
    isLoading,
    refetch: refetchMock,
  } as unknown as ReturnType<typeof useOperators>)
}

function mockMutations(overrides: {
  add?: ReturnType<typeof vi.fn>
  remove?: ReturnType<typeof vi.fn>
  invalidateOperators?: ReturnType<typeof vi.fn>
  addPending?: boolean
} = {}) {
  vi.mocked(useAddOperator).mockReturnValue({
    mutateAsync: overrides.add ?? vi.fn().mockResolvedValue({ admin: OTHER, invite: null }),
    isPending: overrides.addPending ?? false,
  } as unknown as ReturnType<typeof useAddOperator>)
  vi.mocked(useRemoveOperator).mockReturnValue({
    mutateAsync: overrides.remove ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useRemoveOperator>)
  vi.mocked(useInvalidateOperators).mockReturnValue(
    overrides.invalidateOperators ?? vi.fn().mockResolvedValue(undefined),
  )
}

// Operators renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderOperators() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <Operators />
      </MemoryRouter>
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Operators', () => {
  it('lists operators by email, marks the current operator "(you)" with no Remove, and shows Remove for others', () => {
    mockAuth()
    mockOperators([ME, OTHER])
    mockMutations()

    renderOperators()

    const rows = screen.getAllByTestId('datagrid-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('sam@acme.test')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('(you)')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('jo@acme.test')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Remove…' })).toHaveLength(1)
  })

  it('shows "—" for an operator with no name', () => {
    mockAuth()
    mockOperators([ME, OTHER])
    mockMutations()

    renderOperators()

    const rows = screen.getAllByTestId('datagrid-row')
    expect(within(rows[0]!).getByText('Sam')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('—')).toBeInTheDocument()
  })

  it('shows loading skeleton rows while operators are loading', () => {
    mockAuth()
    mockOperators(undefined, true)
    mockMutations()

    renderOperators()

    expect(screen.queryByText('sam@acme.test')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('shows an empty state when there are no operators', () => {
    mockAuth()
    mockOperators([])
    mockMutations()

    renderOperators()

    expect(screen.getByText('No operators yet')).toBeInTheDocument()
  })

  describe('Add operator', () => {
    it('opens a dialog, submits the email, and calls AddAdmin', async () => {
      const user = userEvent.setup()
      const addMock = vi.fn().mockResolvedValue({ admin: OTHER, invite: null } as AdminCreatedOut)
      mockAuth()
      mockOperators([ME])
      mockMutations({ add: addMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Add operator' }))
      await user.type(screen.getByLabelText('Email'), 'jo@acme.test')
      await user.click(screen.getByRole('button', { name: 'Add' }))

      await waitFor(() => expect(addMock).toHaveBeenCalledWith({ data: { email: 'jo@acme.test' } }))
      expect(refetchMock).toHaveBeenCalled()
    })

    it('shows a brief "added" note when no invite comes back (an existing user was promoted)', async () => {
      const user = userEvent.setup()
      const addMock = vi.fn().mockResolvedValue({ admin: OTHER, invite: null } as AdminCreatedOut)
      mockAuth()
      mockOperators([ME])
      mockMutations({ add: addMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Add operator' }))
      await user.type(screen.getByLabelText('Email'), 'jo@acme.test')
      await user.click(screen.getByRole('button', { name: 'Add' }))

      await waitFor(() => expect(screen.getByText('Operator added')).toBeInTheDocument())
      expect(screen.getByText(/jo@acme.test already had an account/)).toBeInTheDocument()
    })

    it('shows the shown-once invite link (copyable) when the response carries an invite', async () => {
      const user = userEvent.setup()
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      const invite = { url: 'https://app.easybiz.test/accept-invite?token=xyz', expires_at: '2026-01-08T00:00:00Z' }
      const addMock = vi.fn().mockResolvedValue({ admin: OTHER, invite } as AdminCreatedOut)
      mockAuth()
      mockOperators([ME])
      mockMutations({ add: addMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Add operator' }))
      await user.type(screen.getByLabelText('Email'), 'jo@acme.test')
      await user.click(screen.getByRole('button', { name: 'Add' }))

      await waitFor(() => expect(screen.getByDisplayValue(invite.url)).toBeInTheDocument())
      expect(screen.getByText(/Expires/)).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Copy' }))
      expect(writeText).toHaveBeenCalledWith(invite.url)
      expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    })

    it('a non-401 error keeps the dialog open and shows a toast', async () => {
      const user = userEvent.setup()
      const addMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 422, code: 'validation', detail: 'email is invalid' }))
      mockAuth()
      mockOperators([ME])
      mockMutations({ add: addMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Add operator' }))
      await user.type(screen.getByLabelText('Email'), 'bad')
      await user.click(screen.getByRole('button', { name: 'Add' }))

      await waitFor(() => expect(screen.getByText("Couldn't add operator")).toBeInTheDocument())
      expect(screen.getByText('email is invalid')).toBeInTheDocument()
      expect(screen.getByLabelText('Email')).toBeInTheDocument()
    })

    it('navigates to /login on a 401', async () => {
      const user = userEvent.setup()
      const addMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' }))
      mockAuth()
      mockOperators([ME])
      mockMutations({ add: addMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Add operator' }))
      await user.type(screen.getByLabelText('Email'), 'jo@acme.test')
      await user.click(screen.getByRole('button', { name: 'Add' }))

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
    })
  })

  describe('Remove operator', () => {
    it('calls RemoveAdmin with the operator id and refetches on success', async () => {
      const user = userEvent.setup()
      const removeMock = vi.fn().mockResolvedValue(undefined)
      mockAuth()
      mockOperators([ME, OTHER])
      mockMutations({ remove: removeMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Remove…' }))

      expect(removeMock).toHaveBeenCalledWith({ adminId: OTHER.id })
      await waitFor(() => expect(refetchMock).toHaveBeenCalled())
    })

    it('a 409 (self/last admin) surfaces the server detail in a toast', async () => {
      const user = userEvent.setup()
      const removeMock = vi
        .fn()
        .mockRejectedValue(
          new ApiError({ status: 409, code: 'admin.conflict', detail: 'cannot remove the last platform admin' }),
        )
      mockAuth()
      mockOperators([ME, OTHER])
      mockMutations({ remove: removeMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Remove…' }))

      await waitFor(() => expect(screen.getByText("Couldn't remove operator")).toBeInTheDocument())
      expect(screen.getByText('cannot remove the last platform admin')).toBeInTheDocument()
    })

    it('navigates to /login on a 401', async () => {
      const user = userEvent.setup()
      const removeMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' }))
      mockAuth()
      mockOperators([ME, OTHER])
      mockMutations({ remove: removeMock })

      renderOperators()

      await user.click(screen.getByRole('button', { name: 'Remove…' }))

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
    })
  })
})

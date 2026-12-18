import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AccrualRunRowOut, LeaveTypeOut, UserOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Accrual } from './Accrual'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useLeaveTypes } from './leaveTypeAdmin'
import { useAccrualRuns, useRunAccrual, useUsers } from './accrualAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./leaveTypeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveTypeAdmin')>('./leaveTypeAdmin')
  return { ...actual, useLeaveTypes: vi.fn() }
})

vi.mock('./accrualAdmin', async () => {
  const actual = await vi.importActual<typeof import('./accrualAdmin')>('./accrualAdmin')
  return {
    ...actual,
    useAccrualRuns: vi.fn(),
    useRunAccrual: vi.fn(),
    useUsers: vi.fn(),
  }
})

const annualType: LeaveTypeOut = {
  id: 'lt-1',
  code: 'ANNUAL',
  name: 'Annual leave',
  paid: true,
  requires_approval: true,
  accrual_rate: '20.00',
  accrual_period: 'annual',
  carryover_cap: null,
  max_balance: null,
  probation_allowance: '0',
  allow_negative: false,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const sana: UserOut = { id: 'user-1', email: 'sana@acme.test', roles: [] }

const run1: AccrualRunRowOut = {
  id: 'run-1',
  leave_type_id: 'lt-1',
  leave_type_code: 'ANNUAL',
  period_key: '2026',
  as_of: '2026-12-01',
  granted: 128,
  actor_id: 'user-1',
  created_at: '2026-12-01T09:00:00Z',
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockAccrualRuns(runs: AccrualRunRowOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useAccrualRuns).mockReturnValue({
    data: runs,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useAccrualRuns>)
  return refetch
}

function mockLeaveTypes(leaveTypes: LeaveTypeOut[]) {
  vi.mocked(useLeaveTypes).mockReturnValue({
    data: leaveTypes,
    isLoading: false,
  } as unknown as ReturnType<typeof useLeaveTypes>)
}

function mockUsers(users: UserOut[]) {
  vi.mocked(useUsers).mockReturnValue({ data: users, isLoading: false } as unknown as ReturnType<typeof useUsers>)
}

function mockRunAccrual(mutateAsync = vi.fn().mockResolvedValue({ granted: 128 })) {
  vi.mocked(useRunAccrual).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useRunAccrual>)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockAccrualRuns([run1])
  mockLeaveTypes([annualType])
  mockUsers([sana])
  mockRunAccrual()
}

function renderAccrual() {
  return render(
    <ToastProvider>
      <Accrual />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Accrual', () => {
  it('renders a history row with the leave-type name and run-by email resolved', () => {
    mockDefaults()

    renderAccrual()

    const table = screen.getByRole('table')
    expect(within(table).getByText('2026')).toBeInTheDocument()
    expect(within(table).getByText('Annual leave')).toBeInTheDocument()
    expect(within(table).getByText('128')).toBeInTheDocument()
    expect(within(table).getByText('sana@acme.test')).toBeInTheDocument()
  })

  it('falls back to an em dash when the actor is missing from the user list', () => {
    mockDefaults()
    mockUsers([])

    renderAccrual()

    const table = screen.getByRole('table')
    expect(within(table).getAllByText('—').length).toBeGreaterThan(0)
    expect(within(table).queryByText('user-1')).not.toBeInTheDocument()
  })

  it('exposes a column filter (not a toolbar dropdown) for Leave type', () => {
    mockDefaults()

    renderAccrual()

    expect(screen.getByRole('button', { name: 'Filter Leave type' })).toBeInTheDocument()
    expect(screen.queryByText('Leave type: All')).not.toBeInTheDocument()
  })

  it('hides Run accrual without hr.settings.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderAccrual()

    expect(screen.queryByRole('button', { name: 'Run accrual' })).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no runs yet', () => {
    mockDefaults()
    mockAccrualRuns([])

    renderAccrual()

    expect(screen.getByText('No accrual runs yet')).toBeInTheDocument()
  })

  describe('Run accrual', () => {
    it('submits the form to RunAccrual, toasts the granted count, and refetches on success', async () => {
      mockDefaults()
      const runMutate = mockRunAccrual(vi.fn().mockResolvedValue({ granted: 42 }))
      const refetch = mockAccrualRuns([run1])

      renderAccrual()
      await userEvent.click(screen.getByRole('button', { name: 'Run accrual' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Leave type' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Annual leave' }))
      await userEvent.type(within(dialog).getByLabelText('Period'), '2026')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Run accrual' }))

      await waitFor(() => expect(runMutate).toHaveBeenCalled())
      const call = runMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ leave_type_id: 'lt-1', period_key: '2026' })
      expect(typeof call.data.as_of).toBe('string')

      await waitFor(() => expect(refetch).toHaveBeenCalled())
      expect(await screen.findByText('42 balances updated')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('singularizes the toast for exactly one balance updated', async () => {
      mockDefaults()
      mockRunAccrual(vi.fn().mockResolvedValue({ granted: 1 }))

      renderAccrual()
      await userEvent.click(screen.getByRole('button', { name: 'Run accrual' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Leave type' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Annual leave' }))
      await userEvent.type(within(dialog).getByLabelText('Period'), '2026')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Run accrual' }))

      expect(await screen.findByText('1 balance updated')).toBeInTheDocument()
    })

    it('disables Run accrual until a leave type and period are set', async () => {
      mockDefaults()

      renderAccrual()
      await userEvent.click(screen.getByRole('button', { name: 'Run accrual' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Run accrual' })).toBeDisabled()

      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Leave type' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Annual leave' }))
      expect(within(dialog).getByRole('button', { name: 'Run accrual' })).toBeDisabled()

      await userEvent.type(within(dialog).getByLabelText('Period'), '2026')
      expect(within(dialog).getByRole('button', { name: 'Run accrual' })).not.toBeDisabled()
    })
  })
})

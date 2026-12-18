import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type LeaveTypeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { LeaveTypes } from './LeaveTypes'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreateLeaveType, useLeaveTypes, useUpdateLeaveType } from './leaveTypeAdmin'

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
  return {
    ...actual,
    useLeaveTypes: vi.fn(),
    useCreateLeaveType: vi.fn(),
    useUpdateLeaveType: vi.fn(),
  }
})

const annual: LeaveTypeOut = {
  id: 'lt-1',
  code: 'ANNUAL',
  name: 'Annual leave',
  paid: true,
  requires_approval: true,
  accrual_rate: '20.00',
  accrual_period: 'annual',
  carryover_cap: '5.00',
  max_balance: '25.00',
  probation_allowance: '5.00',
  allow_negative: false,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const unpaid: LeaveTypeOut = {
  id: 'lt-2',
  code: 'UNPAID',
  name: 'Unpaid leave',
  paid: false,
  requires_approval: true,
  accrual_rate: '0',
  accrual_period: 'none',
  carryover_cap: null,
  max_balance: null,
  probation_allowance: '0',
  allow_negative: true,
  is_active: false,
  created_at: '2026-01-01T00:00:00Z',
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

function mockLeaveTypes(leaveTypes: LeaveTypeOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useLeaveTypes).mockReturnValue({
    data: leaveTypes,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useLeaveTypes>)
  return refetch
}

function mockCreateLeaveType(mutateAsync = vi.fn().mockResolvedValue(annual)) {
  vi.mocked(useCreateLeaveType).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateLeaveType>)
  return mutateAsync
}

function mockUpdateLeaveType(mutateAsync = vi.fn().mockResolvedValue(annual)) {
  vi.mocked(useUpdateLeaveType).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useUpdateLeaveType>)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockLeaveTypes([annual, unpaid])
  mockCreateLeaveType()
  mockUpdateLeaveType()
}

function renderLeaveTypes() {
  return render(
    <ToastProvider>
      <LeaveTypes />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('LeaveTypes', () => {
  it('renders a row per leave type with the design columns', () => {
    mockDefaults()

    renderLeaveTypes()

    const table = screen.getByRole('table')
    expect(within(table).getByText('ANNUAL')).toBeInTheDocument()
    expect(within(table).getByText('Annual leave')).toBeInTheDocument()
    expect(within(table).getByText('20.0 / year')).toBeInTheDocument()
    expect(within(table).getAllByText('Required').length).toBeGreaterThan(0) // both fixtures require approval
    expect(within(table).getByText('5.0')).toBeInTheDocument() // carryover_cap
    expect(within(table).getByText('25.0')).toBeInTheDocument() // max_balance
    expect(within(table).getByText('Unpaid leave')).toBeInTheDocument()
    expect(within(table).getByText('None')).toBeInTheDocument() // unpaid's accrual (no accrual)
    expect(within(table).getAllByText('—').length).toBeGreaterThan(0) // unpaid's null carryover_cap/max_balance
    expect(within(table).getByText('Active')).toBeInTheDocument()
    expect(within(table).getByText('Inactive')).toBeInTheDocument()
  })

  it('exposes a column filter (not a toolbar dropdown) for Status', () => {
    mockDefaults()

    renderLeaveTypes()

    expect(screen.getByRole('button', { name: 'Filter Status' })).toBeInTheDocument()
    expect(screen.queryByText('Status: All')).not.toBeInTheDocument()
  })

  it('hides Add leave type without hr.settings.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderLeaveTypes()

    expect(screen.queryByRole('button', { name: 'New leave type' })).not.toBeInTheDocument()
  })

  describe('Add leave type', () => {
    it('submits the form to CreateLeaveType and refetches on success', async () => {
      mockDefaults()
      const createMutate = mockCreateLeaveType(vi.fn().mockResolvedValue(annual))
      const refetch = mockLeaveTypes([annual, unpaid])

      renderLeaveTypes()
      await userEvent.click(screen.getByRole('button', { name: 'New leave type' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Code'), 'SICK')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Sick leave')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ code: 'SICK', name: 'Sick leave', accrual_period: 'none' })
      await waitFor(() => expect(refetch).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('sends the probation allowance in the create payload', async () => {
      mockDefaults()
      const createMutate = mockCreateLeaveType()
      mockLeaveTypes([annual, unpaid])

      renderLeaveTypes()
      await userEvent.click(screen.getByRole('button', { name: 'New leave type' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Code'), 'CASUAL')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Casual')
      const probation = within(dialog).getByLabelText('Probation allowance')
      await userEvent.clear(probation)
      await userEvent.type(probation, '5')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ code: 'CASUAL', probation_allowance: '5' })
    })

    it('disables Add leave type until code and name are set', async () => {
      mockDefaults()

      renderLeaveTypes()
      await userEvent.click(screen.getByRole('button', { name: 'New leave type' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Code'), 'SICK')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Sick leave')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('a 409 on a duplicate code shows the inline error under the field and keeps the panel open', async () => {
      mockDefaults()
      mockCreateLeaveType(vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'resource.conflict', detail: 'ANNUAL is taken' })))

      renderLeaveTypes()
      await userEvent.click(screen.getByRole('button', { name: 'New leave type' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Code'), 'ANNUAL')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Another annual')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      expect(await within(dialog).findByText('ANNUAL is taken')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })

  describe('Edit leave type', () => {
    it('opens on row click with the leave type loaded', async () => {
      mockDefaults()

      renderLeaveTypes()
      await userEvent.click(screen.getByText('Annual leave'))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByText('Edit Annual leave')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Code')).toHaveValue('ANNUAL')
      expect(within(dialog).getByLabelText('Active')).toBeChecked()
    })

    it('submits UpdateLeaveType with is_active when the toggle is cleared', async () => {
      mockDefaults()
      const updateMutate = mockUpdateLeaveType(vi.fn().mockResolvedValue({ ...annual, is_active: false }))

      renderLeaveTypes()
      await userEvent.click(screen.getByText('Annual leave'))
      const dialog = screen.getByRole('dialog')

      await userEvent.click(within(dialog).getByLabelText('Active'))
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(updateMutate).toHaveBeenCalled())
      const call = updateMutate.mock.calls[0]![0] as { leaveTypeId: string; data: Record<string, unknown> }
      expect(call.leaveTypeId).toBe('lt-1')
      expect(call.data).toMatchObject({ is_active: false })
    })
  })
})

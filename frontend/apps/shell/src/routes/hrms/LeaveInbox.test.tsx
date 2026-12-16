import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { EmployeeOut, LeaveBalanceOut, LeaveRequestOut, LeaveTypeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { LeaveInbox } from './LeaveInbox'
import { useEmployees } from './employeeAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'
import {
  useApproveLeaveRequest,
  useLeaveBalances,
  useMyEmployeeId,
  usePendingLeaveRequests,
  useRejectLeaveRequest,
} from './leaveInboxAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeAdmin')>('./employeeAdmin')
  return { ...actual, useEmployees: vi.fn() }
})

vi.mock('./leaveTypeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveTypeAdmin')>('./leaveTypeAdmin')
  return { ...actual, useLeaveTypes: vi.fn() }
})

vi.mock('./leaveInboxAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveInboxAdmin')>('./leaveInboxAdmin')
  return {
    ...actual,
    usePendingLeaveRequests: vi.fn(),
    useApproveLeaveRequest: vi.fn(),
    useRejectLeaveRequest: vi.fn(),
    useLeaveBalances: vi.fn(),
    useMyEmployeeId: vi.fn(),
  }
})

function makeEmployee(overrides: Partial<EmployeeOut>): EmployeeOut {
  return {
    id: 'emp-x',
    employee_no: 'EB-0000',
    user_id: null,
    first_name: 'First',
    last_name: 'Last',
    middle_name: '',
    preferred_name: '',
    date_of_birth: null,
    gender: '',
    nationality: '',
    email: '',
    personal_email: '',
    phone: '',
    phone_alt: '',
    address_line1: '',
    address_line2: '',
    city: '',
    region: '',
    postal_code: '',
    country_code: '',
    emergency_name: '',
    emergency_phone: '',
    emergency_relationship: '',
    org_unit_id: null,
    position_id: null,
    manager_id: null,
    status: 'active',
    hire_date: '2022-01-01',
    termination_date: null,
    probation_end: null,
    bank_ref: '',
    photo_ref: '',
    custom: {},
    created_at: '2022-01-01T00:00:00Z',
    updated_at: '2022-01-01T00:00:00Z',
    ...overrides,
  }
}

const hira = makeEmployee({ id: 'emp-1', employee_no: 'EB-0001', first_name: 'Hira', last_name: 'Qureshi' })
const sana = makeEmployee({ id: 'emp-2', employee_no: 'EB-0002', first_name: 'Sana', last_name: 'Malik' })

const annualType: LeaveTypeOut = {
  id: 'lt-annual',
  code: 'ANNUAL',
  name: 'Annual leave',
  paid: true,
  requires_approval: true,
  accrual_rate: '20.00',
  accrual_period: 'annual',
  carryover_cap: '5.00',
  max_balance: '25.00',
  probation_allowance: '0',
  allow_negative: false,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const hiraRequest: LeaveRequestOut = {
  id: 'req-hira',
  employee_id: 'emp-1',
  leave_type_code: 'ANNUAL',
  start_date: '2026-12-21',
  end_date: '2026-12-23',
  start_half: false,
  end_half: false,
  working_days: '3.00',
  status: 'pending',
  reason: 'Family travel',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-09T10:00:00Z',
}

const ownRequest: LeaveRequestOut = {
  id: 'req-sana',
  employee_id: 'emp-2',
  leave_type_code: 'ANNUAL',
  start_date: '2027-01-04',
  end_date: '2027-01-06',
  start_half: false,
  end_half: false,
  working_days: '3.00',
  status: 'pending',
  reason: 'Own trip',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-09T10:00:00Z',
}

const overBalanceRequest: LeaveRequestOut = {
  id: 'req-over',
  employee_id: 'emp-1',
  leave_type_code: 'ANNUAL',
  start_date: '2026-12-16',
  end_date: '2026-12-18',
  start_half: false,
  end_half: false,
  working_days: '13.00',
  status: 'pending',
  reason: 'Long trip',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-09T10:00:00Z',
}

const hiraBalance: LeaveBalanceOut = {
  id: 'bal-1',
  employee_id: 'emp-1',
  leave_type_id: 'lt-annual',
  year: 2026,
  balance: '12.00',
}

function mockEmployees(employees: EmployeeOut[] = [hira, sana]) {
  vi.mocked(useEmployees).mockReturnValue({
    data: employees,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useEmployees>)
}

function mockLeaveTypes(leaveTypes: LeaveTypeOut[] = [annualType]) {
  vi.mocked(useLeaveTypes).mockReturnValue({
    data: leaveTypes,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useLeaveTypes>)
}

function mockBalances(balances: LeaveBalanceOut[] = [hiraBalance]) {
  vi.mocked(useLeaveBalances).mockReturnValue({
    data: balances,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useLeaveBalances>)
}

function mockPendingRequests(requests: LeaveRequestOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(usePendingLeaveRequests).mockReturnValue({
    data: requests,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof usePendingLeaveRequests>)
  return refetch
}

function mockApprove(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useApproveLeaveRequest).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useApproveLeaveRequest>)
  return mutateAsync
}

function mockReject(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRejectLeaveRequest).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useRejectLeaveRequest>)
  return mutateAsync
}

function mockMyEmployeeId(id: string | undefined) {
  vi.mocked(useMyEmployeeId).mockReturnValue(id)
}

function mockDefaults(requests: LeaveRequestOut[] = [hiraRequest, ownRequest]) {
  mockEmployees()
  mockLeaveTypes()
  mockBalances()
  mockPendingRequests(requests)
  mockApprove()
  mockReject()
  mockMyEmployeeId('emp-2') // Sana is the viewer
}

function renderInbox() {
  return render(
    <ToastProvider>
      <LeaveInbox />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('LeaveInbox', () => {
  it('renders a row per pending request with resolved employee/type names', () => {
    mockDefaults()

    renderInbox()

    const table = screen.getByRole('table')
    expect(within(table).getByText('Hira Qureshi')).toBeInTheDocument()
    expect(within(table).getAllByText('Annual leave').length).toBeGreaterThan(0)
    expect(within(table).getByText('Mon 21 Dec – Wed 23 Dec')).toBeInTheDocument()
    expect(within(table).getAllByText('3.0').length).toBeGreaterThan(0)
  })

  it('opens the review panel on row click', async () => {
    mockDefaults()

    renderInbox()
    await userEvent.click(screen.getByText('Hira Qureshi'))

    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Family travel')).toBeInTheDocument()
  })

  it('keeps Reject disabled until a reason is typed, then rejects with that note', async () => {
    mockDefaults()
    const rejectMutate = mockReject()

    renderInbox()
    await userEvent.click(screen.getByText('Hira Qureshi'))
    const panel = await screen.findByRole('dialog')

    const rejectButton = within(panel).getByRole('button', { name: 'Reject' })
    expect(rejectButton).toBeDisabled()

    await userEvent.type(within(panel).getByLabelText('Reason for rejecting'), 'Not enough notice')
    expect(rejectButton).toBeEnabled()

    await userEvent.click(rejectButton)

    await waitFor(() =>
      expect(rejectMutate).toHaveBeenCalledWith({ requestId: 'req-hira', data: { note: 'Not enough notice' } }),
    )
  })

  it('calls ApproveLeave when Approve is clicked', async () => {
    mockDefaults()
    const approveMutate = mockApprove()

    renderInbox()
    await userEvent.click(screen.getByText('Hira Qureshi'))
    const panel = await screen.findByRole('dialog')

    await userEvent.click(within(panel).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(approveMutate).toHaveBeenCalledWith({ requestId: 'req-hira' }))
  })

  it("hides Approve for the caller's own request", async () => {
    mockDefaults()

    renderInbox()
    await userEvent.click(screen.getByText('Sana Malik'))
    const panel = await screen.findByRole('dialog')

    expect(within(panel).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    // Reject still available on your own request.
    expect(within(panel).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('shows an over-balance warning when approving would exceed the balance', async () => {
    mockDefaults([overBalanceRequest])

    renderInbox()
    await userEvent.click(screen.getByText('Hira Qureshi'))
    const panel = await screen.findByRole('dialog')

    expect(within(panel).getByText('Exceeds balance')).toBeInTheDocument()
  })

  it('does not show an over-balance warning for a request within balance', async () => {
    mockDefaults([hiraRequest])

    renderInbox()
    await userEvent.click(screen.getByText('Hira Qureshi'))
    const panel = await screen.findByRole('dialog')

    expect(within(panel).queryByText('Exceeds balance')).not.toBeInTheDocument()
  })

  it('shows the empty state when there are no pending requests', () => {
    mockDefaults([])

    renderInbox()

    expect(screen.getByText('No pending requests')).toBeInTheDocument()
  })
})

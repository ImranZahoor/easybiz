import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EmployeeOut, type LeaveBalanceOut, type LeaveRequestOut, type LeaveTypeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { MyLeave } from './MyLeave'
import { useCancelLeave, useCreateLeave, useLeaveTypes, useMe, useMyBalances, useMyLeaveRequests } from './myLeaveAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./myLeaveAdmin', async () => {
  const actual = await vi.importActual<typeof import('./myLeaveAdmin')>('./myLeaveAdmin')
  return {
    ...actual,
    useMe: vi.fn(),
    useMyBalances: vi.fn(),
    useMyLeaveRequests: vi.fn(),
    useLeaveTypes: vi.fn(),
    useCreateLeave: vi.fn(),
    useCancelLeave: vi.fn(),
  }
})

function buildEmployee(): EmployeeOut {
  return {
    id: 'emp-1',
    employee_no: 'EB-0007',
    user_id: 'user-1',
    first_name: 'Bilal',
    last_name: 'Ahmed',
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
    worker_type: 'permanent',
    work_province: '',
    contractor_id: null,
    status: 'active',
    hire_date: '2022-01-01',
    termination_date: null,
    probation_end: null,
    bank_ref: '',
    photo_ref: '',
    custom: {},
    created_at: '2022-01-01T00:00:00Z',
    updated_at: '2022-01-01T00:00:00Z',
  }
}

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

const sickType: LeaveTypeOut = {
  ...annualType,
  id: 'lt-sick',
  code: 'SICK',
  name: 'Sick leave',
}

const annualBalance: LeaveBalanceOut = {
  id: 'bal-1',
  employee_id: 'emp-1',
  leave_type_id: 'lt-annual',
  year: 2026,
  balance: '14.00',
}

const pendingRequest: LeaveRequestOut = {
  id: 'req-1',
  employee_id: 'emp-1',
  leave_type_code: 'ANNUAL',
  start_date: '2026-12-21',
  end_date: '2026-12-22',
  start_half: false,
  end_half: false,
  working_days: '2.00',
  status: 'pending',
  reason: 'Trip',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-09T10:00:00Z',
}

const rejectedRequest: LeaveRequestOut = {
  ...pendingRequest,
  id: 'req-2',
  status: 'rejected',
  decided_by: 'emp-2',
  decided_at: '2026-12-10T10:00:00Z',
}

function mockMe(data: EmployeeOut | undefined, error: unknown = null) {
  vi.mocked(useMe).mockReturnValue({ data, isLoading: false, error } as unknown as ReturnType<typeof useMe>)
}

function mockBalances(balances: LeaveBalanceOut[] = [annualBalance], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useMyBalances).mockReturnValue({ data: balances, isLoading: false, refetch } as unknown as ReturnType<typeof useMyBalances>)
  return refetch
}

function mockRequests(requests: LeaveRequestOut[] = [pendingRequest], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useMyLeaveRequests).mockReturnValue({ data: requests, isLoading: false, refetch } as unknown as ReturnType<typeof useMyLeaveRequests>)
  return refetch
}

function mockLeaveTypes(leaveTypes: LeaveTypeOut[] = [annualType, sickType]) {
  vi.mocked(useLeaveTypes).mockReturnValue({ data: leaveTypes, isLoading: false } as unknown as ReturnType<typeof useLeaveTypes>)
}

function mockCreateLeave(mutateAsync = vi.fn().mockResolvedValue(pendingRequest)) {
  vi.mocked(useCreateLeave).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCreateLeave>)
  return mutateAsync
}

function mockCancelLeave(mutateAsync = vi.fn().mockResolvedValue(pendingRequest)) {
  vi.mocked(useCancelLeave).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCancelLeave>)
  return mutateAsync
}

function mockDefaults() {
  mockMe(buildEmployee())
  mockBalances()
  mockRequests()
  mockLeaveTypes()
  mockCreateLeave()
  mockCancelLeave()
}

function renderLeave() {
  return render(
    <ToastProvider>
      <MyLeave />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

/** Picks the 15th of whatever month the (freshly opened) calendar grid is showing. */
async function pickADay(dateFieldName: string) {
  await userEvent.click(screen.getByRole('button', { name: dateFieldName }))
  const grid = screen.getByRole('grid')
  const day = within(grid)
    .getAllByRole('button')
    .find((button) => button.textContent === '15')
  expect(day).toBeDefined()
  await userEvent.click(day!)
}

describe('MyLeave', () => {
  it('renders the balances summary and the requests grid', () => {
    mockDefaults()
    renderLeave()

    expect(screen.getByText('14.0 days')).toBeInTheDocument()
    // "Annual leave" appears both in the balances card and the requests grid's Type column/filter.
    expect(screen.getAllByText('Annual leave').length).toBeGreaterThan(0)
    const table = screen.getByRole('table')
    expect(within(table).getByText('Mon 21 Dec – Tue 22 Dec')).toBeInTheDocument()
    expect(within(table).getByText('2.0')).toBeInTheDocument()
    expect(within(table).getByText('Pending')).toBeInTheDocument()
  })

  it("shows a friendly state when the caller isn't an employee (404)", () => {
    mockMe(undefined, new ApiError({ status: 404, code: 'not_found', detail: 'no employee record' }))
    mockBalances([])
    mockRequests([])
    mockLeaveTypes([])
    mockCreateLeave()
    mockCancelLeave()

    renderLeave()

    expect(screen.getByText("You don't have an employee record")).toBeInTheDocument()
  })

  describe('Request leave', () => {
    it('submits CreateLeave without an employee_id', async () => {
      mockDefaults()
      const createMutate = mockCreateLeave()
      renderLeave()

      await userEvent.click(screen.getByRole('button', { name: 'Request leave' }))
      const panel = screen.getByRole('dialog')

      await userEvent.click(within(panel).getByLabelText('Leave type'))
      await userEvent.click(await screen.findByRole('option', { name: 'Sick leave' }))
      await pickADay('Start date')
      await pickADay('End date')

      await userEvent.click(within(panel).getByRole('button', { name: 'Request leave' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).not.toHaveProperty('employee_id')
      expect(call.data.leave_type_code).toBe('SICK')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('disables Request leave until a type and both dates are set', async () => {
      mockDefaults()
      renderLeave()

      await userEvent.click(screen.getByRole('button', { name: 'Request leave' }))
      const panel = screen.getByRole('dialog')
      expect(within(panel).getByRole('button', { name: 'Request leave' })).toBeDisabled()

      await userEvent.click(within(panel).getByLabelText('Leave type'))
      await userEvent.click(await screen.findByRole('option', { name: 'Annual leave' }))
      expect(within(panel).getByRole('button', { name: 'Request leave' })).toBeDisabled()

      await pickADay('Start date')
      await pickADay('End date')
      expect(within(panel).getByRole('button', { name: 'Request leave' })).not.toBeDisabled()
    })
  })

  describe('Cancel', () => {
    it('shows Cancel for a pending own request and calls CancelLeave after a two-step confirm', async () => {
      mockDefaults()
      const cancelMutate = mockCancelLeave()
      renderLeave()

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByText('Cancel this request?')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Confirm cancel' }))

      await waitFor(() => expect(cancelMutate).toHaveBeenCalledWith({ requestId: 'req-1' }))
    })

    it('does not offer Cancel for a rejected request', () => {
      mockDefaults()
      mockRequests([rejectedRequest])
      renderLeave()

      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    })
  })
})

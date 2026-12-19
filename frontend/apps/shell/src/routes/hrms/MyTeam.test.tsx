import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { LeaveBalanceOut, LeaveRequestOut, LeaveTypeOut, PositionOut, TeamMemberOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { MyTeam } from './MyTeam'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useMyReports, useMyReportsLeave } from './myTeamAdmin'
import { useActOnLeaveTask, useLeaveBalances, useLeaveTasks, useMyEmployeeId } from './leaveInboxAdmin'
import { usePositions } from './positionAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./myTeamAdmin', async () => {
  const actual = await vi.importActual<typeof import('./myTeamAdmin')>('./myTeamAdmin')
  return { ...actual, useMyReports: vi.fn(), useMyReportsLeave: vi.fn() }
})

vi.mock('./leaveInboxAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveInboxAdmin')>('./leaveInboxAdmin')
  return {
    ...actual,
    useLeaveTasks: vi.fn(),
    useActOnLeaveTask: vi.fn(),
    useLeaveBalances: vi.fn(),
    useMyEmployeeId: vi.fn(),
  }
})

vi.mock('./positionAdmin', async () => {
  const actual = await vi.importActual<typeof import('./positionAdmin')>('./positionAdmin')
  return { ...actual, usePositions: vi.fn() }
})

vi.mock('./leaveTypeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveTypeAdmin')>('./leaveTypeAdmin')
  return { ...actual, useLeaveTypes: vi.fn() }
})

function isoOffset(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

function member(over: Partial<TeamMemberOut>): TeamMemberOut {
  return {
    id: 'm1',
    employee_no: 'EB-1',
    first_name: 'Ada',
    last_name: 'Lovelace',
    preferred_name: '',
    email: 'ada@acme.test',
    phone: '555-0100',
    org_unit_id: null,
    position_id: 'p1',
    manager_id: 'me',
    status: 'active',
    hire_date: '2024-01-01',
    ...over,
  }
}

function leave(over: Partial<LeaveRequestOut>): LeaveRequestOut {
  return {
    id: 'lr1',
    employee_id: 'm1',
    leave_type_code: 'annual',
    start_date: isoOffset(1),
    end_date: isoOffset(3),
    start_half: false,
    end_half: false,
    working_days: '3.00',
    status: 'pending',
    reason: '',
    decided_by: null,
    decided_at: null,
    created_at: '2026-12-01T00:00:00Z',
    ...over,
  }
}

const reports: TeamMemberOut[] = [
  member({ id: 'm1', first_name: 'Ada', last_name: 'Lovelace', manager_id: 'me' }),
  member({ id: 'm2', first_name: 'Bo', last_name: 'Finch', manager_id: 'm1', position_id: null }),
]
const positions = [{ id: 'p1', title: 'Engineer' }] as unknown as PositionOut[]
const leaveTypes = [{ id: 'lt-annual', code: 'annual', name: 'Annual leave' }] as unknown as LeaveTypeOut[]
const balances = [
  { id: 'b1', employee_id: 'm1', leave_type_id: 'lt-annual', year: 2026, balance: '12.00' },
] as unknown as LeaveBalanceOut[]

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'u1', email: 'me@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function query<T>(hook: unknown, data: T, extra: Record<string, unknown> = {}) {
  vi.mocked(hook as () => unknown).mockReturnValue({ data, isLoading: false, refetch: vi.fn().mockResolvedValue(undefined), ...extra } as never)
}

function mockMutation(hook: unknown, mutateAsync = vi.fn().mockResolvedValue({})) {
  vi.mocked(hook as () => unknown).mockReturnValue({ mutateAsync, isPending: false } as never)
  return mutateAsync
}

function mockDefaults(teamLeave: LeaveRequestOut[] = [leave({})]) {
  mockAuth()
  query(useMyReports, reports)
  query(useMyReportsLeave, teamLeave)
  query(usePositions, positions)
  query(useLeaveTypes, leaveTypes)
  query(useLeaveBalances, balances)
  query(useLeaveTasks, teamLeave.map((request) => ({ id: `task-${request.id}`, entity_id: request.id })))
  vi.mocked(useMyEmployeeId).mockReturnValue('me')
  mockMutation(useActOnLeaveTask)
}

function renderMyTeam() {
  return render(
    <ToastProvider>
      <MyTeam />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MyTeam', () => {
  it('shows the three summary cards', () => {
    mockDefaults([
      leave({ id: 'off', employee_id: 'm1', status: 'approved', start_date: isoOffset(-1), end_date: isoOffset(1) }),
      leave({ id: 'wait', employee_id: 'm2', status: 'pending' }),
    ])

    renderMyTeam()

    expect(screen.getByText('Off today')).toBeInTheDocument()
    expect(screen.getByText('Waiting for you')).toBeInTheDocument()
    expect(screen.getByText('Off next week')).toBeInTheDocument()
  })

  it('renders the roster with relationship and resolved position', () => {
    mockDefaults()

    renderMyTeam()

    const roster = screen.getAllByRole('table')[0]!
    expect(within(roster).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(roster).getByText('Engineer')).toBeInTheDocument()
    expect(within(roster).getByText('Direct')).toBeInTheDocument() // m1 → manager "me"
    expect(within(roster).getByText('Indirect')).toBeInTheDocument() // m2 → manager "m1"
  })

  it('opens a report panel with upcoming leave and balances, no contact details', async () => {
    mockDefaults([leave({ id: 'up', employee_id: 'm1', status: 'approved', start_date: isoOffset(2), end_date: isoOffset(4) })])

    renderMyTeam()
    await userEvent.click(screen.getByText('Ada Lovelace'))

    expect(await screen.findByText('Upcoming leave')).toBeInTheDocument()
    expect(screen.getByText('Leave balances')).toBeInTheDocument()
    expect(screen.getByText('12.0')).toBeInTheDocument() // balance, one decimal
    expect(screen.queryByText('ada@acme.test')).not.toBeInTheDocument() // no contact details
    expect(screen.queryByText('555-0100')).not.toBeInTheDocument()
  })

  it('lets an approver open the approval panel from the awaiting list', async () => {
    mockDefaults([leave({ id: 'pend', employee_id: 'm1', status: 'pending' })])

    renderMyTeam()
    const awaiting = screen.getAllByRole('table')[1]!
    await userEvent.click(within(awaiting).getByText('Annual leave'))

    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })

  it('does not open an approval panel without hr.leave.approve', async () => {
    mockDefaults([leave({ id: 'pend', employee_id: 'm1', status: 'pending' })])
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'hr.leave.approve') })

    renderMyTeam()
    const awaiting = screen.getAllByRole('table')[1]!
    await userEvent.click(within(awaiting).getByText('Annual leave'))

    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  })
})

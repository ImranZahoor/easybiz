import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CaseOut, EmployeeOut, UserOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Cases } from './Cases'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCases, useCloseCase, useOpenCase, useUpdateCase } from './caseAdmin'
import { useEmployees } from './employeeAdmin'
import { useUsers } from './accrualAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./caseAdmin', async () => {
  const actual = await vi.importActual<typeof import('./caseAdmin')>('./caseAdmin')
  return { ...actual, useCases: vi.fn(), useOpenCase: vi.fn(), useUpdateCase: vi.fn(), useCloseCase: vi.fn() }
})

vi.mock('./employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeAdmin')>('./employeeAdmin')
  return { ...actual, useEmployees: vi.fn() }
})

vi.mock('./accrualAdmin', async () => {
  const actual = await vi.importActual<typeof import('./accrualAdmin')>('./accrualAdmin')
  return { ...actual, useUsers: vi.fn() }
})

const ada: EmployeeOut = {
  id: 'emp-1',
  employee_no: 'EB-0001',
  user_id: null,
  first_name: 'Ada',
  last_name: 'Lovelace',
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
  manager: null,
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'active',
  hire_date: '2024-01-01',
  termination_date: null,
  probation_end: null,
  bank_ref: '',
  photo_ref: '',
  custom: {},
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
}

const grievance: CaseOut = {
  id: 'case-1',
  employee_id: 'emp-1',
  kind: 'grievance',
  subject: 'Overtime dispute',
  notes: 'Raised during the Tuesday standup.',
  status: 'open',
  opened_by: 'u1',
  created_at: '2026-11-23T09:00:00Z',
  closed_at: null,
}

const closed: CaseOut = {
  id: 'case-2',
  employee_id: 'emp-1',
  kind: 'disciplinary',
  subject: 'Attendance',
  notes: 'Resolved after a written warning.',
  status: 'closed',
  opened_by: 'u2',
  created_at: '2026-10-01T09:00:00Z',
  closed_at: '2026-10-20T09:00:00Z',
}

const users = [
  { id: 'u1', email: 'dana@acme.test' },
  { id: 'u2', email: 'lee@acme.test' },
] as unknown as UserOut[]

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

function mockCases(cases: CaseOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useCases).mockReturnValue({ data: cases, isLoading: false, refetch } as unknown as ReturnType<typeof useCases>)
  return refetch
}

function mockMutation(hook: typeof useOpenCase | typeof useUpdateCase | typeof useCloseCase, mutateAsync = vi.fn().mockResolvedValue(grievance)) {
  vi.mocked(hook as (...args: never[]) => unknown).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockCases([grievance, closed])
  vi.mocked(useEmployees).mockReturnValue({ data: [ada], isLoading: false } as unknown as ReturnType<typeof useEmployees>)
  vi.mocked(useUsers).mockReturnValue({ data: users, isLoading: false } as unknown as ReturnType<typeof useUsers>)
  mockMutation(useOpenCase)
  mockMutation(useUpdateCase)
  mockMutation(useCloseCase)
}

function renderCases() {
  return render(
    <ToastProvider>
      <Cases />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Cases', () => {
  it('renders a row per case with the employee, kind label, subject, status and opened-by email', () => {
    mockDefaults()

    renderCases()

    const table = screen.getByRole('table')
    expect(within(table).getAllByText('Ada Lovelace').length).toBe(2)
    expect(within(table).getByText('Overtime dispute')).toBeInTheDocument()
    expect(within(table).getByText('Grievance')).toBeInTheDocument()
    expect(within(table).getByText('dana@acme.test')).toBeInTheDocument()
    expect(within(table).getByText('Closed')).toBeInTheDocument()
  })

  it('narrows via Kind and Status column filters, not toolbar dropdowns', () => {
    mockDefaults()

    renderCases()

    expect(screen.getByRole('button', { name: 'Filter Kind' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filter Status' })).toBeInTheDocument()
    expect(screen.queryByText('Kind: All')).not.toBeInTheDocument()
  })

  it('shows the Open case button only with hr.case.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'hr.case.manage') })

    renderCases()

    expect(screen.queryByRole('button', { name: 'New case' })).not.toBeInTheDocument()
  })

  it('opens a detail panel on row click with the confidential warning and notes', async () => {
    mockDefaults()

    renderCases()
    await userEvent.click(screen.getByText('Overtime dispute'))

    expect(await screen.findByText(/Confidential/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Raised during the Tuesday standup.')).toBeInTheDocument()
  })

  it('closes a case through the two-step confirm', async () => {
    mockDefaults()
    const closeCase = mockMutation(useCloseCase)

    renderCases()
    await userEvent.click(screen.getByText('Overtime dispute'))
    await userEvent.click(await screen.findByRole('button', { name: 'Close case' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close case' }))

    await waitFor(() => expect(closeCase).toHaveBeenCalledWith({ caseId: 'case-1' }))
  })

  it('hides the Close action for an already-closed case', async () => {
    mockDefaults()

    renderCases()
    await userEvent.click(screen.getByText('Attendance'))

    await screen.findByText(/Confidential/)
    expect(screen.queryByRole('button', { name: 'Close case' })).not.toBeInTheDocument()
  })
})

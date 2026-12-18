import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EmployeeOut, type HrPolicyOut, type PolicyAckOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Policies } from './Policies'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreatePolicy, usePolicies, usePolicyAcks, usePolicyEmployees, useUpdatePolicy } from './policyAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./policyAdmin', async () => {
  const actual = await vi.importActual<typeof import('./policyAdmin')>('./policyAdmin')
  return {
    ...actual,
    usePolicies: vi.fn(),
    useCreatePolicy: vi.fn(),
    useUpdatePolicy: vi.fn(),
    usePolicyAcks: vi.fn(),
    usePolicyEmployees: vi.fn(),
  }
})

const conduct: HrPolicyOut = {
  id: 'pol-1',
  code: 'COND',
  name: 'Code of conduct',
  version: '2',
  body: 'Be excellent.',
  is_active: true,
  created_at: '2026-11-23T00:00:00Z',
}

function employee(over: Partial<EmployeeOut>): EmployeeOut {
  return { id: 'e', first_name: 'A', last_name: 'B', status: 'active', ...over } as unknown as EmployeeOut
}

const employees = [
  employee({ id: 'e1', first_name: 'Ada', last_name: 'Lovelace' }),
  employee({ id: 'e2', first_name: 'Bo', last_name: 'Finch' }),
]
const acks: PolicyAckOut[] = [{ id: 'a1', policy_id: 'pol-1', employee_id: 'e1', version: '2', created_at: '2026-11-24T00:00:00Z' }]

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

function mockPolicies(policies: HrPolicyOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(usePolicies).mockReturnValue({ data: policies, isLoading: false, refetch } as unknown as ReturnType<typeof usePolicies>)
  return refetch
}

function mockMutation(hook: unknown, mutateAsync = vi.fn().mockResolvedValue(conduct)) {
  vi.mocked(hook as () => unknown).mockReturnValue({ mutateAsync, isPending: false } as never)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockPolicies([conduct])
  mockMutation(useCreatePolicy)
  mockMutation(useUpdatePolicy)
  vi.mocked(usePolicyAcks).mockReturnValue({ data: acks } as unknown as ReturnType<typeof usePolicyAcks>)
  vi.mocked(usePolicyEmployees).mockReturnValue({ data: employees } as unknown as ReturnType<typeof usePolicyEmployees>)
}

function renderScreen() {
  return render(
    <ToastProvider>
      <Policies />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Policies', () => {
  it('renders a row per policy with code, name, version and status', () => {
    mockDefaults()

    renderScreen()

    const table = screen.getByRole('table')
    expect(within(table).getByText('COND')).toBeInTheDocument()
    expect(within(table).getByText('Code of conduct')).toBeInTheDocument()
    expect(within(table).getByText('2')).toBeInTheDocument()
  })

  it('shows acknowledgement progress and who is outstanding in the detail panel', async () => {
    mockDefaults()

    renderScreen()
    await userEvent.click(screen.getByText('Code of conduct'))

    expect(await screen.findByText('Acknowledged by 1 of 2')).toBeInTheDocument()
    expect(screen.getByText(/1 outstanding: Bo Finch/)).toBeInTheDocument()
  })

  it('shows the Add policy button only with hr.settings.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'hr.settings.manage') })

    renderScreen()

    expect(screen.queryByRole('button', { name: 'New policy' })).not.toBeInTheDocument()
  })

  it('surfaces a duplicate-code 409 inline and keeps the panel open', async () => {
    mockDefaults()
    mockMutation(
      useCreatePolicy,
      vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'resource.conflict', detail: "code 'COND' already exists" })),
    )

    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'New policy' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Code'), 'COND')
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Code of conduct')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await within(dialog).findByText("code 'COND' already exists")).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

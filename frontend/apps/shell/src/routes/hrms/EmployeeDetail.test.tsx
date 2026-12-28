import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type {
  CaseOut,
  ChecklistRunOut,
  ContractOut,
  DocumentOut,
  EducationOut,
  EmployeeOut,
  EmploymentEventOut,
  ExperienceOut,
  LeaveRequestOut,
  LeaveTypeOut,
  OrgUnitOut,
  PositionOut,
  UserOut,
} from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { EmployeeDetail } from './EmployeeDetail'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCustomFields, useEmployees, useOrgUnits, usePositions } from './employeeAdmin'
import {
  useAddContract,
  useAddDocument,
  useAddEducation,
  useAddExperience,
  useContracts,
  useDocuments,
  useEducation,
  useEmployee,
  useEmployeeHistory,
  useExperience,
  useRemoveContract,
  useRemoveDocument,
  useRemoveEducation,
  useRemoveExperience,
  useTerminateEmployee,
  useUpdateContract,
  useUpdateDocument,
  useUpdateEducation,
  useUpdateEmployee,
  useUpdateExperience,
  useUsers,
  useEmployeeChecklists,
  useEmployeeLeave,
  useEmployeeCases,
} from './employeeDetailAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'
import { useDocumentKinds } from './documentKindAdmin'
import { pickFile, uploadDocumentFile } from './documentFiles'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useParams: () => ({ id: 'emp-1' }) }
})

vi.mock('./employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeAdmin')>('./employeeAdmin')
  return {
    ...actual,
    useEmployees: vi.fn(),
    usePositions: vi.fn(),
    useOrgUnits: vi.fn(),
    useCustomFields: vi.fn(),
  }
})

vi.mock('./employeeDetailAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeDetailAdmin')>('./employeeDetailAdmin')
  return {
    ...actual,
    useEmployee: vi.fn(),
    useEmployeeHistory: vi.fn(),
    useContracts: vi.fn(),
    useEducation: vi.fn(),
    useExperience: vi.fn(),
    useDocuments: vi.fn(),
    useUpdateEmployee: vi.fn(),
    useTerminateEmployee: vi.fn(),
    useAddContract: vi.fn(),
    useUpdateContract: vi.fn(),
    useRemoveContract: vi.fn(),
    useAddEducation: vi.fn(),
    useUpdateEducation: vi.fn(),
    useRemoveEducation: vi.fn(),
    useAddExperience: vi.fn(),
    useUpdateExperience: vi.fn(),
    useRemoveExperience: vi.fn(),
    useAddDocument: vi.fn(),
    useUpdateDocument: vi.fn(),
    useRemoveDocument: vi.fn(),
    useUsers: vi.fn(),
    useEmployeeChecklists: vi.fn(),
    useEmployeeLeave: vi.fn(),
    useEmployeeCases: vi.fn(),
  }
})

vi.mock('./leaveTypeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveTypeAdmin')>('./leaveTypeAdmin')
  return { ...actual, useLeaveTypes: vi.fn() }
})

vi.mock('./documentKindAdmin', async () => {
  const actual = await vi.importActual<typeof import('./documentKindAdmin')>('./documentKindAdmin')
  return {
    ...actual,
    useDocumentKinds: vi.fn(() => ({
      data: [
        { id: 'dk1', name: 'Permit', is_active: true },
        { id: 'dk2', name: 'Licence', is_active: true },
      ],
    })),
  }
})

vi.mock('./documentFiles', () => ({
  pickFile: vi.fn(),
  uploadDocumentFile: vi.fn(),
  downloadDocumentFile: vi.fn(),
}))

const engineering: PositionOut = {
  id: 'pos-1',
  code: 'ENG',
  title: 'Senior Frontend Engineer',
  grade_id: null,
  grade_code: null,
  grade_name: null,
  cadre_id: null,
  cadre_code: null,
  cadre_name: null,
  description: '',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const engineeringUnit: OrgUnitOut = {
  id: 'org-1',
  name: 'Engineering',
  kind: 'department',
  parent_id: null,
  manager: null,
  member_count: 2,
  members: [],
  children: [],
}

const bilal: EmployeeOut = {
  id: 'emp-1',
  employee_no: 'EB-0007',
  user_id: null,
  first_name: 'Bilal',
  last_name: 'Ahmed',
  middle_name: '',
  preferred_name: '',
  date_of_birth: null,
  gender: '',
  nationality: '',
  email: 'bilal@acme.test',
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
  org_unit_id: 'org-1',
  position_id: 'pos-1',
  manager_id: 'emp-2',
  manager: { id: 'emp-2', label: 'Omar Farooq' },
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'active',
  hire_date: '2022-03-01',
  termination_date: null,
  probation_end: null,
  bank_ref: '',
  photo_ref: '',
  custom: {},
  created_at: '2022-03-01T00:00:00Z',
  updated_at: '2022-03-01T00:00:00Z',
}

const terminatedBilal: EmployeeOut = {
  ...bilal,
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'terminated',
  termination_date: '2026-06-30',
}

const historyEvents: EmploymentEventOut[] = [
  {
    id: 'evt-1',
    employee_id: 'emp-1',
    kind: 'promoted',
    effective_date: '2025-07-01',
    from_value: 'Frontend Engineer',
    to_value: 'Senior Frontend Engineer',
    note: 'Annual review',
    actor_id: 'actor-1',
    created_at: '2025-07-01T00:00:00Z',
  },
  {
    id: 'evt-2',
    employee_id: 'emp-1',
    kind: 'hired',
    effective_date: '2022-03-01',
    from_value: '',
    to_value: 'Frontend Engineer',
    note: '',
    actor_id: null,
    created_at: '2022-03-01T00:00:00Z',
  },
]

const sanaMalik: UserOut = {
  id: 'actor-1',
  email: 'sana.malik@acme.test',
  roles: [],
}

const permanentContract: ContractOut = {
  id: 'contract-1',
  employee_id: 'emp-1',
  kind: 'permanent',
  start_date: '2023-03-01',
  end_date: null,
  weekly_hours: '40.00',
  created_at: '2023-03-01T00:00:00Z',
}

const workPermitDocument: DocumentOut = {
  id: 'doc-1',
  employee_id: 'emp-1',
  kind: 'Permit',
  name: 'Work permit',
  issued_date: '2024-12-08',
  expiry_date: '2026-12-08',
  file_ref: '',
  created_at: '2024-12-08T00:00:00Z',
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

function mockEmployee(employee: EmployeeOut | undefined, refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useEmployee).mockReturnValue({
    data: employee,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useEmployee>)
  return refetch
}

function mockHistory(events: EmploymentEventOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useEmployeeHistory).mockReturnValue({
    data: events,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useEmployeeHistory>)
  return refetch
}

function mockContracts(contracts: ContractOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useContracts).mockReturnValue({
    data: contracts,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useContracts>)
  return refetch
}

function mockEducation(items: EducationOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useEducation).mockReturnValue({
    data: items,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useEducation>)
  return refetch
}

function mockExperience(items: ExperienceOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useExperience).mockReturnValue({
    data: items,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useExperience>)
  return refetch
}

function mockDocuments(items: DocumentOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDocuments).mockReturnValue({
    data: items,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useDocuments>)
  return refetch
}

function mockUsers(users: UserOut[]) {
  vi.mocked(useUsers).mockReturnValue({ data: users, isLoading: false } as unknown as ReturnType<typeof useUsers>)
}

function mockMutation<T>(mutateAsync: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({} as T)) {
  return { mutateAsync, isPending: false } as unknown as { mutateAsync: typeof mutateAsync; isPending: boolean }
}

function mockDefaults() {
  mockAuth()
  mockEmployee(bilal)
  mockHistory(historyEvents)
  mockContracts([permanentContract])
  mockEducation([])
  mockExperience([])
  mockDocuments([workPermitDocument])
  mockUsers([sanaMalik])
  vi.mocked(usePositions).mockReturnValue({ data: [engineering], isLoading: false } as unknown as ReturnType<typeof usePositions>)
  vi.mocked(useOrgUnits).mockReturnValue({ data: [engineeringUnit], isLoading: false } as unknown as ReturnType<typeof useOrgUnits>)
  vi.mocked(useCustomFields).mockReturnValue({ data: [], isLoading: false } as unknown as ReturnType<typeof useCustomFields>)
  vi.mocked(useEmployees).mockReturnValue({ data: [bilal], isLoading: false } as unknown as ReturnType<typeof useEmployees>)
  vi.mocked(useUpdateEmployee).mockReturnValue(mockMutation<EmployeeOut>() as unknown as ReturnType<typeof useUpdateEmployee>)
  vi.mocked(useTerminateEmployee).mockReturnValue(mockMutation<EmployeeOut>() as unknown as ReturnType<typeof useTerminateEmployee>)
  vi.mocked(useAddContract).mockReturnValue(mockMutation<ContractOut>() as unknown as ReturnType<typeof useAddContract>)
  vi.mocked(useUpdateContract).mockReturnValue(mockMutation<ContractOut>() as unknown as ReturnType<typeof useUpdateContract>)
  vi.mocked(useRemoveContract).mockReturnValue(mockMutation<void>() as unknown as ReturnType<typeof useRemoveContract>)
  vi.mocked(useAddEducation).mockReturnValue(mockMutation<EducationOut>() as unknown as ReturnType<typeof useAddEducation>)
  vi.mocked(useUpdateEducation).mockReturnValue(mockMutation<EducationOut>() as unknown as ReturnType<typeof useUpdateEducation>)
  vi.mocked(useRemoveEducation).mockReturnValue(mockMutation<void>() as unknown as ReturnType<typeof useRemoveEducation>)
  vi.mocked(useAddExperience).mockReturnValue(mockMutation<ExperienceOut>() as unknown as ReturnType<typeof useAddExperience>)
  vi.mocked(useUpdateExperience).mockReturnValue(mockMutation<ExperienceOut>() as unknown as ReturnType<typeof useUpdateExperience>)
  vi.mocked(useRemoveExperience).mockReturnValue(mockMutation<void>() as unknown as ReturnType<typeof useRemoveExperience>)
  vi.mocked(useAddDocument).mockReturnValue(mockMutation<DocumentOut>() as unknown as ReturnType<typeof useAddDocument>)
  vi.mocked(useUpdateDocument).mockReturnValue(mockMutation<DocumentOut>() as unknown as ReturnType<typeof useUpdateDocument>)
  vi.mocked(useRemoveDocument).mockReturnValue(mockMutation<void>() as unknown as ReturnType<typeof useRemoveDocument>)
  vi.mocked(useEmployeeChecklists).mockReturnValue({ data: [], isLoading: false } as unknown as ReturnType<typeof useEmployeeChecklists>)
  vi.mocked(useEmployeeLeave).mockReturnValue({ data: [], isLoading: false } as unknown as ReturnType<typeof useEmployeeLeave>)
  vi.mocked(useEmployeeCases).mockReturnValue({ data: [], isLoading: false } as unknown as ReturnType<typeof useEmployeeCases>)
  vi.mocked(useLeaveTypes).mockReturnValue({ data: [], isLoading: false } as unknown as ReturnType<typeof useLeaveTypes>)
}

function renderDetail() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/hrms/employees/emp-1']}>
        <EmployeeDetail />
      </MemoryRouter>
    </ToastProvider>,
  )
}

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

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('EmployeeDetail', () => {
  it('survives the loading→loaded transition without a hooks-order error (regression)', () => {
    // Cold cache: `employee` loads after the first render. Every hook (incl. the column useMemos)
    // must sit above the loading guard, or the second render calls more hooks than the first and
    // React throws "Rendered more hooks than during the previous render" (shown as "page not found").
    mockDefaults()
    vi.mocked(useEmployee).mockReturnValue({ data: undefined, isLoading: true } as unknown as ReturnType<typeof useEmployee>)

    // Fresh element each render so React actually re-renders the (same-position) EmployeeDetail
    // fiber — preserving its hook state — rather than bailing out on an identical element reference.
    const tree = () => (
      <ToastProvider>
        <MemoryRouter initialEntries={['/hrms/employees/emp-1']}>
          <EmployeeDetail />
        </MemoryRouter>
      </ToastProvider>
    )
    const { rerender } = render(tree())
    expect(screen.queryByRole('heading', { name: 'Bilal Ahmed' })).not.toBeInTheDocument()

    // Same component instance re-renders with the resolved employee (the full tree, more hooks).
    mockEmployee(bilal)
    rerender(tree())

    expect(screen.getByRole('heading', { name: 'Bilal Ahmed' })).toBeInTheDocument()
  })

  it('renders the name, employee number and status, and exactly the built tabs', () => {
    mockDefaults()

    renderDetail()

    expect(screen.getByRole('heading', { name: 'Bilal Ahmed' })).toBeInTheDocument()
    expect(screen.getByText('EB-0007')).toBeInTheDocument()
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0)

    expect(screen.getByRole('tab', { name: 'Profile' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Employment' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Education and experience' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Documents' })).toBeInTheDocument()

    // Oversight tabs: Checklists always; Leave/Cases with their permissions (all granted in mockDefaults).
    expect(screen.getByRole('tab', { name: 'Checklists' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Leave' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Cases' })).toBeInTheDocument()
  })

  it('defaults to the Employment tab, showing contracts, history and the summary card', () => {
    mockDefaults()

    renderDetail()

    expect(screen.getByText('Contracts')).toBeInTheDocument()
    expect(screen.getByText('Permanent')).toBeInTheDocument()
    expect(screen.getByText('Open-ended')).toBeInTheDocument()
    expect(screen.getByText('40.0')).toBeInTheDocument()

    expect(screen.getByText('History')).toBeInTheDocument()
    expect(screen.getByText('Promoted')).toBeInTheDocument()
    expect(screen.getByText('Frontend Engineer → Senior Frontend Engineer · Annual review')).toBeInTheDocument()
    expect(screen.getByText('by sana.malik@acme.test')).toBeInTheDocument()
    expect(screen.queryByText('by actor-1')).not.toBeInTheDocument()
    expect(screen.getByText('Hired')).toBeInTheDocument()

    expect(screen.getByText('Senior Frontend Engineer')).toBeInTheDocument() // resolved position
    expect(screen.getByText('Engineering')).toBeInTheDocument() // resolved org unit
    expect(screen.getByText('Omar Farooq')).toBeInTheDocument() // manager ref label
    expect(screen.getByText('Confirmed')).toBeInTheDocument() // null probation_end
  })

  it("falls back to a dash — never the raw uuid — for a history event's actor when the user is gone, and shows nothing for a null actor_id", () => {
    mockDefaults()
    mockUsers([]) // the actor (and everyone else) is missing from the user list, e.g. removed
    renderDetail()

    expect(screen.getByText('by —')).toBeInTheDocument()
    expect(screen.queryByText('by actor-1')).not.toBeInTheDocument()
    // evt-2 (the "Hired" event) has a null actor_id, so it gets no "by" line at all — only evt-1's does.
    expect(screen.getAllByText(/^by /)).toHaveLength(1)
  })

  describe('Terminate', () => {
    it('shows the Terminate button for an active employee with hr.employee.manage', () => {
      mockDefaults()
      renderDetail()
      expect(screen.getByRole('button', { name: 'Terminate' })).toBeInTheDocument()
    })

    it('hides the Terminate button without hr.employee.manage', () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })
      renderDetail()
      expect(screen.queryByRole('button', { name: 'Terminate' })).not.toBeInTheDocument()
    })

    it('hides the Terminate button for an already-terminated employee', () => {
      mockDefaults()
      mockEmployee(terminatedBilal)
      renderDetail()
      expect(screen.queryByRole('button', { name: 'Terminate' })).not.toBeInTheDocument()
    })

    it('keeps Terminate employee disabled until the full name is typed, then submits and refetches', async () => {
      mockDefaults()
      const terminateMutate = vi.fn().mockResolvedValue(bilal)
      vi.mocked(useTerminateEmployee).mockReturnValue(
        mockMutation(terminateMutate) as unknown as ReturnType<typeof useTerminateEmployee>,
      )
      const refetchEmployee = mockEmployee(bilal)
      const refetchHistory = mockHistory(historyEvents)

      renderDetail()
      await userEvent.click(screen.getByRole('button', { name: 'Terminate' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Terminate employee' })).toBeDisabled()

      await pickADay('Effective date')
      expect(within(dialog).getByRole('button', { name: 'Terminate employee' })).toBeDisabled()

      await userEvent.type(within(dialog).getByLabelText('Type Bilal Ahmed to confirm'), 'Bilal Ahmed')
      expect(within(dialog).getByRole('button', { name: 'Terminate employee' })).not.toBeDisabled()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Terminate employee' }))

      await waitFor(() => expect(terminateMutate).toHaveBeenCalled())
      const call = terminateMutate.mock.calls[0]![0] as { employeeId: string; data: Record<string, unknown> }
      expect(call.employeeId).toBe('emp-1')
      expect(call.data.effective_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      await waitFor(() => expect(refetchEmployee).toHaveBeenCalled())
      await waitFor(() => expect(refetchHistory).toHaveBeenCalled())
    })
  })

  describe('Contracts', () => {
    it('hides the Contracts section without hr.contract.read', () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })
      renderDetail()
      expect(screen.queryByText('Contracts')).not.toBeInTheDocument()
    })

    it('hides Add contract without hr.contract.manage but still shows the section', () => {
      mockDefaults()
      mockAuth({
        hasPermission: vi.fn((perm: string) => perm !== 'hr.contract.manage' && perm !== 'hr.employee.manage'),
      })
      renderDetail()
      expect(screen.getByText('Contracts')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New contract' })).not.toBeInTheDocument()
    })

    it('requires an end date for a fixed-term contract before Add contract is enabled', async () => {
      mockDefaults()
      renderDetail()

      await userEvent.click(screen.getByRole('button', { name: 'New contract' }))
      const dialog = screen.getByRole('dialog')

      // Permanent (the default kind) only needs a start date.
      await pickADay('Start date')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()

      // Switching to fixed term re-gates on an end date too.
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Kind' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Fixed term' }))
      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()

      await pickADay('End date')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('submits a new contract to AddContract and refetches on success', async () => {
      mockDefaults()
      const addMutate = vi.fn().mockResolvedValue(permanentContract)
      vi.mocked(useAddContract).mockReturnValue(mockMutation(addMutate) as unknown as ReturnType<typeof useAddContract>)
      const refetchContracts = mockContracts([permanentContract])

      renderDetail()
      await userEvent.click(screen.getByRole('button', { name: 'New contract' }))
      const dialog = screen.getByRole('dialog')
      await pickADay('Start date')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(addMutate).toHaveBeenCalled())
      const call = addMutate.mock.calls[0]![0] as { employeeId: string; data: Record<string, unknown> }
      expect(call.employeeId).toBe('emp-1')
      expect(call.data.kind).toBe('permanent')
      await waitFor(() => expect(refetchContracts).toHaveBeenCalled())
    })
  })

  describe('Profile edit (per-section)', () => {
    function mockCapturingUpdate() {
      const capture = vi.fn().mockResolvedValue({})
      vi.mocked(useUpdateEmployee).mockReturnValue(
        mockMutation(capture) as unknown as ReturnType<typeof useUpdateEmployee>,
      )
      return capture
    }

    it('hides the section Edit buttons without hr.employee.manage', () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })
      renderDetail()
      expect(screen.queryByRole('button', { name: 'Edit identity' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit job' })).not.toBeInTheDocument()
    })

    it('opens a prefilled Identity section with Gender as a select', async () => {
      mockDefaults()
      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Profile' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit identity' }))
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByLabelText('First name')).toHaveValue('Bilal')
      expect(within(dialog).getByRole('combobox', { name: 'Gender' })).toBeInTheDocument()
    })

    it('saves only the Identity section fields (not job or contact)', async () => {
      mockDefaults()
      const capture = mockCapturingUpdate()
      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Profile' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit identity' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.type(within(dialog).getByLabelText('Middle name'), 'Khan')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(capture).toHaveBeenCalled())
      const data = capture.mock.calls[0]![0].data as Record<string, unknown>
      expect(data).toHaveProperty('middle_name', 'Khan')
      expect(data).not.toHaveProperty('org_unit_id')
      expect(data).not.toHaveProperty('email')
    })

    it('Contact section cascades Country → Region → City', async () => {
      mockDefaults()
      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Profile' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit contact' }))
      const dialog = screen.getByRole('dialog')
      // Region is gated on a supported country; bilal has none, so it starts disabled.
      expect(within(dialog).getByRole('combobox', { name: 'Region' })).toBeDisabled()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Country' }))
      await userEvent.click(screen.getByRole('option', { name: 'Pakistan (PK)' }))
      expect(within(dialog).getByRole('combobox', { name: 'Region' })).not.toBeDisabled()
      // City is gated on region.
      expect(within(dialog).getByRole('combobox', { name: 'City' })).toBeDisabled()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Region' }))
      await userEvent.click(screen.getByRole('option', { name: 'Sindh' }))
      expect(within(dialog).getByRole('combobox', { name: 'City' })).not.toBeDisabled()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'City' }))
      expect(screen.getByRole('option', { name: 'Karachi' })).toBeInTheDocument()
    })

    it('Contact section uses a Country select (not a free text code)', async () => {
      mockDefaults()
      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Profile' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit contact' }))
      const dialog = screen.getByRole('dialog')
      // A combobox, not a text input — prevents the "+92" overflow that 500'd the PATCH.
      expect(within(dialog).getByRole('combobox', { name: 'Country' })).toBeInTheDocument()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Country' }))
      expect(screen.getByRole('option', { name: 'Pakistan (PK)' })).toBeInTheDocument()
    })

    it('Job section edits hire date and saves only job keys', async () => {
      mockDefaults()
      const capture = mockCapturingUpdate()
      renderDetail()
      // Employment is the default tab; its summary Edit opens the Job section.
      await userEvent.click(screen.getByRole('button', { name: 'Edit job' }))
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByRole('button', { name: 'Hire date' })).toBeInTheDocument()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(capture).toHaveBeenCalled())
      const data = capture.mock.calls[0]![0].data as Record<string, unknown>
      expect(data).toHaveProperty('org_unit_id')
      expect(data).toHaveProperty('hire_date')
      expect(data).not.toHaveProperty('email')
    })

    it('blocks saving the Job section when hire date is cleared (hire date is required)', async () => {
      mockDefaults()
      renderDetail()
      await userEvent.click(screen.getByRole('button', { name: 'Edit job' }))
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Clear date' }))
      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    it('hides every section Edit button for a terminated employee', () => {
      mockDefaults()
      mockEmployee(terminatedBilal)
      renderDetail()
      expect(screen.queryByRole('button', { name: 'Edit identity' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit job' })).not.toBeInTheDocument()
    })
  })

  describe('Terminated employee read-only', () => {
    it('hides Add contract and shows the termination date in the summary', () => {
      mockDefaults()
      mockEmployee(terminatedBilal)
      renderDetail()

      expect(screen.queryByRole('button', { name: 'New contract' })).not.toBeInTheDocument()
      expect(screen.getAllByText('Terminated').length).toBeGreaterThan(0)
      expect(screen.getByText('30 Jun 2026')).toBeInTheDocument()
    })

    it('still shows the history timeline for a terminated employee', () => {
      mockDefaults()
      mockEmployee(terminatedBilal)
      renderDetail()
      expect(screen.getByText('Hired')).toBeInTheDocument()
    })
  })

  describe('Education and experience tab', () => {
    it('hides Add education/Add experience without hr.employee.manage', async () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })
      renderDetail()

      await userEvent.click(screen.getByRole('tab', { name: 'Education and experience' }))
      expect(screen.queryByRole('button', { name: 'New education' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New experience' })).not.toBeInTheDocument()
    })

    it('shows Add education/Add experience with hr.employee.manage', async () => {
      mockDefaults()
      renderDetail()

      await userEvent.click(screen.getByRole('tab', { name: 'Education and experience' }))
      expect(screen.getByRole('button', { name: 'New education' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'New experience' })).toBeInTheDocument()
    })
  })

  describe('Documents tab', () => {
    it('renders the documents list, showing No file for a document without an uploaded file', async () => {
      mockDefaults()
      renderDetail()

      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      expect(screen.getByText('Work permit')).toBeInTheDocument()
      expect(screen.getByText('Permit')).toBeInTheDocument()
      expect(screen.getByText('No file')).toBeInTheDocument()
    })

    it('hides the Documents list without hr.document.read', async () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn((perm: string) => perm !== 'hr.document.read') })
      renderDetail()

      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      expect(screen.queryByText('Work permit')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New document' })).not.toBeInTheDocument()
    })

    it('hides Add document (and per-row Edit) without hr.document.manage, but still lists documents', async () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn((perm: string) => perm !== 'hr.document.manage') })
      renderDetail()

      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      expect(screen.getByText('Work permit')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New document' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    })

    it('submits a new document to AddDocument and refetches on success', async () => {
      mockDefaults()
      const addMutate = vi.fn().mockResolvedValue(workPermitDocument)
      vi.mocked(useAddDocument).mockReturnValue(mockMutation(addMutate) as unknown as ReturnType<typeof useAddDocument>)
      const refetchDocuments = mockDocuments([workPermitDocument])

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      await userEvent.click(screen.getByRole('button', { name: 'New document' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Kind' }))
      await userEvent.click(screen.getByRole('option', { name: 'Licence' }))
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Forklift licence')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(addMutate).toHaveBeenCalled())
      const call = addMutate.mock.calls[0]![0] as { employeeId: string; data: Record<string, unknown> }
      expect(call.employeeId).toBe('emp-1')
      expect(call.data).toMatchObject({ kind: 'Licence', name: 'Forklift licence' })
      await waitFor(() => expect(refetchDocuments).toHaveBeenCalled())
    })

    it('document Kind picker offers only active catalog kinds', async () => {
      mockDefaults()
      vi.mocked(useDocumentKinds).mockReturnValueOnce({
        data: [
          { id: 'dk1', name: 'Permit', is_active: true },
          { id: 'dk2', name: 'Retired', is_active: false },
        ],
      } as unknown as ReturnType<typeof useDocumentKinds>)

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      await userEvent.click(screen.getByRole('button', { name: 'New document' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Kind' }))
      expect(screen.getByRole('option', { name: 'Permit' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Retired' })).not.toBeInTheDocument()
    })

    it('attaches a chosen file to the new document after creating it', async () => {
      mockDefaults()
      const created: DocumentOut = { ...workPermitDocument, id: 'doc-new' }
      const addMutate = vi.fn().mockResolvedValue(created)
      vi.mocked(useAddDocument).mockReturnValue(mockMutation(addMutate) as unknown as ReturnType<typeof useAddDocument>)
      const refetchDocuments = mockDocuments([workPermitDocument])
      const file = new File(['x'], 'licence.pdf', { type: 'application/pdf' })
      vi.mocked(pickFile).mockImplementation((onPicked) => onPicked(file))
      vi.mocked(uploadDocumentFile).mockResolvedValue(undefined)

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      await userEvent.click(screen.getByRole('button', { name: 'New document' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Kind' }))
      await userEvent.click(screen.getByRole('option', { name: 'Licence' }))
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Forklift licence')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Choose file' }))
      expect(within(dialog).getByText('licence.pdf')).toBeInTheDocument()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(addMutate).toHaveBeenCalled())
      await waitFor(() => expect(uploadDocumentFile).toHaveBeenCalledWith('emp-1', 'doc-new', file))
      await waitFor(() => expect(refetchDocuments).toHaveBeenCalled())
    })

    it('edits a document via UpdateDocument, prefilling the panel', async () => {
      mockDefaults()
      const updateMutate = vi.fn().mockResolvedValue(workPermitDocument)
      vi.mocked(useUpdateDocument).mockReturnValue(
        mockMutation(updateMutate) as unknown as ReturnType<typeof useUpdateDocument>,
      )

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('combobox', { name: 'Kind' })).toHaveTextContent('Permit')
      expect(within(dialog).getByLabelText('Name')).toHaveValue('Work permit')

      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(updateMutate).toHaveBeenCalled())
      const call = updateMutate.mock.calls[0]![0] as { employeeId: string; documentId: string; data: Record<string, unknown> }
      expect(call.employeeId).toBe('emp-1')
      expect(call.documentId).toBe('doc-1')
    })

    it('removes a document via a two-step confirm', async () => {
      mockDefaults()
      const removeMutate = vi.fn().mockResolvedValue(undefined)
      vi.mocked(useRemoveDocument).mockReturnValue(
        mockMutation(removeMutate) as unknown as ReturnType<typeof useRemoveDocument>,
      )
      const refetchDocuments = mockDocuments([workPermitDocument])

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.click(within(dialog).getByRole('button', { name: 'Remove document' }))
      expect(within(dialog).queryByRole('button', { name: 'Remove document' })).not.toBeInTheDocument()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm remove' }))

      await waitFor(() => expect(removeMutate).toHaveBeenCalledWith({ employeeId: 'emp-1', documentId: 'doc-1' }))
      await waitFor(() => expect(refetchDocuments).toHaveBeenCalled())
    })
  })

  describe('Oversight tabs (Checklists / Leave / Cases)', () => {
    const run = {
      id: 'run-1',
      employee_id: 'emp-1',
      template_id: 'tpl-1',
      trigger: 'onboarding',
      status: 'open',
      created_at: '2026-11-01T00:00:00Z',
      items: [
        { id: 'it-1', run_id: 'run-1', order: 0, label: 'Issue laptop', assignee_role: 'IT', status: 'done', completed_by: 'u1', completed_at: '2026-11-02T00:00:00Z' },
        { id: 'it-2', run_id: 'run-1', order: 1, label: 'Add to payroll', assignee_role: 'HR', status: 'pending', completed_by: null, completed_at: null },
      ],
    } as unknown as ChecklistRunOut
    const leave = { id: 'lr-1', employee_id: 'emp-1', leave_type_code: 'annual', start_date: '2026-12-20', end_date: '2026-12-22', start_half: false, end_half: false, working_days: '3.00', status: 'approved', reason: '', decided_by: null, decided_at: null, created_at: '2026-12-01T00:00:00Z' } as unknown as LeaveRequestOut
    const annual = { id: 'lt-1', code: 'annual', name: 'Annual leave' } as unknown as LeaveTypeOut
    const hrCase = { id: 'case-1', employee_id: 'emp-1', kind: 'grievance', subject: 'Pay dispute', notes: '', status: 'open', opened_by: 'u1', created_at: '2026-11-23T00:00:00Z', closed_at: null } as unknown as CaseOut

    it('shows the employee’s checklist runs and items on the Checklists tab', async () => {
      mockDefaults()
      vi.mocked(useEmployeeChecklists).mockReturnValue({ data: [run], isLoading: false } as unknown as ReturnType<typeof useEmployeeChecklists>)

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Checklists' }))

      expect(await screen.findByText('Onboarding checklist')).toBeInTheDocument()
      expect(screen.getByText('Issue laptop')).toBeInTheDocument()
      expect(screen.getByText('Add to payroll')).toBeInTheDocument()
    })

    it('shows the Leave tab only with hr.leave.read_all, listing the employee’s requests', async () => {
      mockDefaults()
      vi.mocked(useEmployeeLeave).mockReturnValue({ data: [leave], isLoading: false } as unknown as ReturnType<typeof useEmployeeLeave>)
      vi.mocked(useLeaveTypes).mockReturnValue({ data: [annual], isLoading: false } as unknown as ReturnType<typeof useLeaveTypes>)

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Leave' }))

      expect(await screen.findByText('Annual leave')).toBeInTheDocument()
    })

    it('hides the Leave and Cases tabs without their permissions', () => {
      mockDefaults()
      mockAuth({ hasPermission: vi.fn((code: string) => code !== 'hr.leave.read_all' && code !== 'hr.case.read') })

      renderDetail()

      expect(screen.queryByRole('tab', { name: 'Leave' })).not.toBeInTheDocument()
      expect(screen.queryByRole('tab', { name: 'Cases' })).not.toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Checklists' })).toBeInTheDocument() // always visible
    })

    it('lists the employee’s cases on the Cases tab', async () => {
      mockDefaults()
      vi.mocked(useEmployeeCases).mockReturnValue({ data: [hrCase], isLoading: false } as unknown as ReturnType<typeof useEmployeeCases>)

      renderDetail()
      await userEvent.click(screen.getByRole('tab', { name: 'Cases' }))

      expect(await screen.findByText('Pay dispute')).toBeInTheDocument()
      expect(screen.getByText('Grievance')).toBeInTheDocument()
    })
  })
})

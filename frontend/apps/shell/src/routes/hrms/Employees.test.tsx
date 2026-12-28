import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  ApiError,
  type CustomFieldOut,
  type EmployeeOut,
  type LeaveRequestOut,
  type OrgUnitOut,
  type PositionOut,
} from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Employees } from './Employees'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useApprovedLeave,
  useCreateEmployee,
  useCustomFields,
  useEmployees,
  useOrgUnits,
  usePositions,
  useUsers,
} from './employeeAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeAdmin')>('./employeeAdmin')
  return {
    ...actual,
    useEmployees: vi.fn(),
    usePositions: vi.fn(),
    useOrgUnits: vi.fn(),
    useCustomFields: vi.fn(),
    useCreateEmployee: vi.fn(),
    useUsers: vi.fn(),
    useApprovedLeave: vi.fn(),
  }
})

const engineering: PositionOut = {
  id: 'pos-1',
  code: 'ENG',
  title: 'Engineering Manager',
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

const sana: EmployeeOut = {
  id: 'emp-1',
  employee_no: 'EB-0001',
  user_id: null,
  first_name: 'Sana',
  last_name: 'Malik',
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

const daniyal: EmployeeOut = {
  ...sana,
  id: 'emp-2',
  employee_no: 'EB-0023',
  first_name: 'Daniyal',
  last_name: 'Sheikh',
  org_unit_id: 'org-1',
  position_id: 'pos-1',
  manager_id: 'emp-1',
  manager: { id: 'emp-1', label: 'Sana Malik' },
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'terminated',
}

const assetTagField: CustomFieldOut = {
  id: 'cf-1',
  key: 'asset_tag',
  label: 'Laptop asset tag',
  kind: 'string',
  options: [],
  required: false,
  employee_editable: true,
  is_active: true,
  order: 0,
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

function mockEmployees(employees: EmployeeOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useEmployees).mockReturnValue({
    data: employees,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useEmployees>)
  return refetch
}

function mockPositions(positions: PositionOut[]) {
  vi.mocked(usePositions).mockReturnValue({ data: positions, isLoading: false } as unknown as ReturnType<typeof usePositions>)
}

function mockOrgUnits(units: OrgUnitOut[]) {
  vi.mocked(useOrgUnits).mockReturnValue({ data: units, isLoading: false } as unknown as ReturnType<typeof useOrgUnits>)
}

function mockCustomFields(fields: CustomFieldOut[]) {
  vi.mocked(useCustomFields).mockReturnValue({ data: fields, isLoading: false } as unknown as ReturnType<typeof useCustomFields>)
}

function mockCreateEmployee(mutateAsync = vi.fn().mockResolvedValue(sana)) {
  vi.mocked(useCreateEmployee).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateEmployee>)
  return mutateAsync
}

function mockUsers(users: { id: string; email: string }[]) {
  vi.mocked(useUsers).mockReturnValue({ data: users, isLoading: false } as unknown as ReturnType<typeof useUsers>)
}

function mockApprovedLeave(leave: LeaveRequestOut[] = []) {
  vi.mocked(useApprovedLeave).mockReturnValue({ data: leave } as unknown as ReturnType<typeof useApprovedLeave>)
}

function mockDefaults() {
  mockAuth()
  mockEmployees([sana, daniyal])
  mockPositions([engineering])
  mockOrgUnits([engineeringUnit])
  mockCustomFields([])
  mockCreateEmployee()
  mockUsers([{ id: 'user-1', email: 'sana@acme.test' }])
  mockApprovedLeave([])
}

function renderEmployees() {
  return render(
    <ToastProvider>
      <Employees />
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

describe('Employees', () => {
  it('renders a row per employee with No/Name/Designation/Department/Manager/Status, resolving ids to names', () => {
    mockDefaults()

    renderEmployees()

    expect(screen.getByText('EB-0001')).toBeInTheDocument()
    expect(screen.getByText('EB-0023')).toBeInTheDocument()
    expect(screen.getByText('Daniyal Sheikh')).toBeInTheDocument()
    expect(screen.getByText('Engineering Manager')).toBeInTheDocument()
    expect(screen.getByText('Engineering')).toBeInTheDocument()
    // "Sana Malik" appears twice: the Name cell (row 1) and the Manager cell (row 2, Daniyal's manager).
    expect(screen.getAllByText('Sana Malik')).toHaveLength(2)
    // Daniyal's manager is Sana (a resolved Ref label); Sana herself has no manager.
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Terminated')).toBeInTheDocument()
  })

  it('shows an On leave chip for an active employee with approved leave covering today', () => {
    mockDefaults()
    // A range spanning any plausible "today" so the derivation fires regardless of the run date.
    mockApprovedLeave([
      {
        id: 'lr-1',
        employee_id: 'emp-1',
        leave_type_code: 'annual',
        start_date: '2000-01-01',
        end_date: '2100-01-01',
        start_half: false,
        end_half: false,
        working_days: '1.00',
        status: 'approved',
        reason: '',
        decided_by: null,
        decided_at: null,
        created_at: '2024-01-01T00:00:00Z',
      },
    ])

    renderEmployees()

    expect(screen.getByText('On leave')).toBeInTheDocument()
    // Sana (the only active employee) is now On leave, so no row reads plain Active.
    expect(screen.queryByText('Active')).not.toBeInTheDocument()
  })

  it('hides the Add employee button without hr.employee.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderEmployees()

    expect(screen.queryByRole('button', { name: 'New employee' })).not.toBeInTheDocument()
  })

  it('shows the Add employee button with hr.employee.manage', () => {
    mockDefaults()

    renderEmployees()

    expect(screen.getByRole('button', { name: 'New employee' })).toBeInTheDocument()
  })

  // Drive the new-employee wizard: fill Identity (step 1) → Next → Job hire date (step 2) → Next,
  // leaving the panel on step 3 (Account & custom). Returns the dialog.
  async function reachAccountStep() {
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Employee no'), 'EB-0099')
    await userEvent.type(within(dialog).getByLabelText('First name'), 'Ali')
    await userEvent.type(within(dialog).getByLabelText('Last name'), 'Raza')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
    await pickADay('Hire date')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
    return dialog
  }

  describe('Add employee', () => {
    it('offers only department-kind org units in the Department picker', async () => {
      mockDefaults()
      mockOrgUnits([
        engineeringUnit, // kind: department
        { ...engineeringUnit, id: 'org-2', name: 'Revenue Division', kind: 'division' },
      ])
      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = screen.getByRole('dialog')
      // Department lives on the Job step — advance past Identity first.
      await userEvent.type(within(dialog).getByLabelText('Employee no'), 'EB-0099')
      await userEvent.type(within(dialog).getByLabelText('First name'), 'Ali')
      await userEvent.type(within(dialog).getByLabelText('Last name'), 'Raza')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
      await userEvent.click(screen.getByRole('combobox', { name: 'Department' }))
      expect(screen.getByRole('option', { name: 'Engineering' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Revenue Division' })).not.toBeInTheDocument()
    })

    it('submits the required fields plus hire date to CreateEmployee and refetches on success', async () => {
      mockDefaults()
      const createMutate = mockCreateEmployee(vi.fn().mockResolvedValue(sana))
      const refetch = mockEmployees([sana, daniyal])

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ employee_no: 'EB-0099', first_name: 'Ali', last_name: 'Raza' })
      expect(call.data.hire_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(call.data.user_id).toBeNull() // no account linked unless one is picked
      await waitFor(() => expect(refetch).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('gates each wizard step: Next is disabled until the step is valid', async () => {
      mockDefaults()

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = screen.getByRole('dialog')

      // Step 1 (Identity): Next disabled until emp no + first + last are set.
      expect(within(dialog).getByRole('button', { name: 'Next' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Employee no'), 'EB-0099')
      await userEvent.type(within(dialog).getByLabelText('First name'), 'Ali')
      await userEvent.type(within(dialog).getByLabelText('Last name'), 'Raza')
      expect(within(dialog).getByRole('button', { name: 'Next' })).not.toBeDisabled()

      // Step 2 (Job): Next disabled until hire date is set.
      await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
      expect(within(dialog).getByRole('button', { name: 'Next' })).toBeDisabled()
      await pickADay('Hire date')
      expect(within(dialog).getByRole('button', { name: 'Next' })).not.toBeDisabled()

      // Step 3 (Account & custom): Save is enabled.
      await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('renders a registered custom field and sends its value in the custom map', async () => {
      mockDefaults()
      mockCustomFields([assetTagField])
      const createMutate = mockCreateEmployee(vi.fn().mockResolvedValue(sana))

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()

      // Custom fields are on the final (Account & custom) step.
      expect(within(dialog).getByText('Custom fields')).toBeInTheDocument()
      await userEvent.type(within(dialog).getByLabelText('Laptop asset tag'), 'LT-001')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data.custom).toEqual({ asset_tag: 'LT-001' })
    })

    it('a 409 on a duplicate employee_no jumps back to Identity and shows the inline error', async () => {
      mockDefaults()
      mockCreateEmployee(
        vi.fn().mockRejectedValue(
          new ApiError({ status: 409, code: 'resource.conflict', detail: "employee_no 'EB-0099' already exists" }),
        ),
      )

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      // The clash is on a step-1 field, so the wizard returns to Identity and shows the error there.
      expect(await within(dialog).findByText("employee_no 'EB-0099' already exists")).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Employee no')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('offers a Linked user account field on the Account step', async () => {
      mockDefaults()

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()

      expect(within(dialog).getByRole('combobox', { name: 'Linked user account' })).toBeInTheDocument()
    })

    it('a 409 for an already-linked user surfaces inline on the Account step', async () => {
      mockDefaults()
      mockCreateEmployee(
        vi.fn().mockRejectedValue(
          new ApiError({ status: 409, code: 'resource.conflict', detail: 'user is already linked to an employee' }),
        ),
      )

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      expect(await within(dialog).findByText('user is already linked to an employee')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('a non-409 error shows a toast instead of the inline field error', async () => {
      mockDefaults()
      mockCreateEmployee(
        vi.fn().mockRejectedValue(new ApiError({ status: 422, code: 'validation', detail: 'invalid payload' })),
      )

      renderEmployees()
      await userEvent.click(screen.getByRole('button', { name: 'New employee' }))
      const dialog = await reachAccountStep()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      expect(await screen.findByText("Couldn't add employee")).toBeInTheDocument()
      expect(within(dialog).queryByText('invalid payload')).not.toBeInTheDocument()
    })
  })
})

import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EmployeeOut, type PositionOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Positions } from './Positions'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreatePosition, useEmployees, usePositions, useUpdatePosition } from './positionAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./positionAdmin', async () => {
  const actual = await vi.importActual<typeof import('./positionAdmin')>('./positionAdmin')
  return {
    ...actual,
    usePositions: vi.fn(),
    useEmployees: vi.fn(),
    useCreatePosition: vi.fn(),
    useUpdatePosition: vi.fn(),
  }
})
vi.mock('./gradeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./gradeAdmin')>('./gradeAdmin')
  return { ...actual, useGrades: vi.fn(() => ({ data: [] })) }
})
vi.mock('./cadreAdmin', async () => {
  const actual = await vi.importActual<typeof import('./cadreAdmin')>('./cadreAdmin')
  return { ...actual, useCadres: vi.fn(() => ({ data: [] })) }
})

const engineering: PositionOut = {
  id: 'pos-1',
  code: 'ENG-FE',
  title: 'Frontend Engineer',
  grade_id: null,
  grade_code: 'G4',
  grade_name: 'Grade 4',
  cadre_id: null,
  cadre_code: 'TECH',
  cadre_name: 'Technical IC',
  description: 'Builds and maintains the customer-facing web apps.',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const retired: PositionOut = {
  id: 'pos-2',
  code: 'OLD-DEV',
  title: 'Web Developer',
  grade_id: null,
  grade_code: 'G3',
  grade_name: 'Grade 3',
  cadre_id: null,
  cadre_code: null,
  cadre_name: null,
  description: '',
  is_active: false,
  created_at: '2026-01-01T00:00:00Z',
}

function employee(overrides: Partial<EmployeeOut>): EmployeeOut {
  return {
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
    ...overrides,
  }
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

function mockPositions(positions: PositionOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(usePositions).mockReturnValue({
    data: positions,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof usePositions>)
  return refetch
}

function mockEmployees(employees: EmployeeOut[]) {
  vi.mocked(useEmployees).mockReturnValue({ data: employees, isLoading: false } as unknown as ReturnType<typeof useEmployees>)
}

function mockCreatePosition(mutateAsync = vi.fn().mockResolvedValue(engineering)) {
  vi.mocked(useCreatePosition).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreatePosition>)
  return mutateAsync
}

function mockUpdatePosition(mutateAsync = vi.fn().mockResolvedValue(engineering)) {
  vi.mocked(useUpdatePosition).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useUpdatePosition>)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockPositions([engineering, retired])
  mockEmployees([employee({ id: 'e1', position_id: 'pos-1' }), employee({ id: 'e2', position_id: 'pos-1' })])
  mockCreatePosition()
  mockUpdatePosition()
}

function renderPositions() {
  return render(
    <ToastProvider>
      <Positions />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Positions', () => {
  it('renders a row per position with Code/Title/Grade/Employees/Status, the Employees count derived from employees', () => {
    mockDefaults()

    renderPositions()

    const table = screen.getByRole('table')
    expect(within(table).getByText('ENG-FE')).toBeInTheDocument()
    expect(within(table).getByText('Frontend Engineer')).toBeInTheDocument()
    expect(within(table).getByText(/G4/)).toBeInTheDocument()
    expect(within(table).getByText('2')).toBeInTheDocument() // pos-1 headcount
    expect(within(table).getByText('0')).toBeInTheDocument() // pos-2 headcount (no employees assigned)
    expect(within(table).getByText('Active')).toBeInTheDocument()
    expect(within(table).getByText('Inactive')).toBeInTheDocument()
  })

  it('exposes a column filter (not a toolbar dropdown) for Status', () => {
    mockDefaults()

    renderPositions()

    expect(screen.getByRole('button', { name: 'Filter Status' })).toBeInTheDocument()
    expect(screen.queryByText('Status: All')).not.toBeInTheDocument()
  })

  it('hides Add position without hr.position.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderPositions()

    expect(screen.queryByRole('button', { name: 'New designation' })).not.toBeInTheDocument()
  })

  describe('Add position', () => {
    it('submits the title (plus any optional fields) to CreatePosition and refetches on success', async () => {
      mockDefaults()
      const createMutate = mockCreatePosition(vi.fn().mockResolvedValue(engineering))
      const refetch = mockPositions([engineering, retired])

      renderPositions()
      await userEvent.click(screen.getByRole('button', { name: 'New designation' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Title'), 'QA Engineer')
      await userEvent.type(within(dialog).getByLabelText('Code'), 'ENG-QA')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ title: 'QA Engineer', code: 'ENG-QA' })
      await waitFor(() => expect(refetch).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('disables Add position until a title is set', async () => {
      mockDefaults()

      renderPositions()
      await userEvent.click(screen.getByRole('button', { name: 'New designation' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Title'), 'QA Engineer')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('a 409 on a duplicate code shows the inline error under the field and keeps the panel open', async () => {
      mockDefaults()
      mockCreatePosition(vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'resource.conflict', detail: 'ENG-FE is taken' })))

      renderPositions()
      await userEvent.click(screen.getByRole('button', { name: 'New designation' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Title'), 'Another Engineer')
      await userEvent.type(within(dialog).getByLabelText('Code'), 'ENG-FE')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      expect(await within(dialog).findByText('ENG-FE is taken')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })

  describe('Edit position', () => {
    it('opens on row click with the position loaded, including the Active toggle', async () => {
      mockDefaults()

      renderPositions()
      await userEvent.click(screen.getByText('Frontend Engineer'))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByText('Edit Frontend Engineer')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Title')).toHaveValue('Frontend Engineer')
      expect(within(dialog).getByLabelText('Active')).toBeChecked()
    })

    it('submits UpdatePosition with is_active when the toggle is cleared', async () => {
      mockDefaults()
      const updateMutate = mockUpdatePosition(vi.fn().mockResolvedValue({ ...engineering, is_active: false }))

      renderPositions()
      await userEvent.click(screen.getByText('Frontend Engineer'))
      const dialog = screen.getByRole('dialog')

      await userEvent.click(within(dialog).getByLabelText('Active'))
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(updateMutate).toHaveBeenCalled())
      const call = updateMutate.mock.calls[0]![0] as { positionId: string; data: Record<string, unknown> }
      expect(call.positionId).toBe('pos-1')
      expect(call.data).toMatchObject({ is_active: false })
    })
  })
})

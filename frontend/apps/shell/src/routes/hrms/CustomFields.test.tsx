import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type CustomFieldOut, type EmployeeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { CustomFields } from './CustomFields'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreateCustomField, useCustomFields, useEmployees } from './customFieldAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./customFieldAdmin', async () => {
  const actual = await vi.importActual<typeof import('./customFieldAdmin')>('./customFieldAdmin')
  return {
    ...actual,
    useCustomFields: vi.fn(),
    useEmployees: vi.fn(),
    useCreateCustomField: vi.fn(),
  }
})

const assetTag: CustomFieldOut = {
  id: 'cf-1',
  key: 'asset_tag',
  label: 'Laptop asset tag',
  kind: 'string',
  options: [],
  required: false,
  employee_editable: false,
  is_active: true,
  order: 0,
  created_at: '2026-01-01T00:00:00Z',
}

const tshirtSize: CustomFieldOut = {
  id: 'cf-2',
  key: 'tshirt_size',
  label: 'T-shirt size',
  kind: 'enum',
  options: ['S', 'M', 'L'],
  required: false,
  employee_editable: true,
  is_active: true,
  order: 1,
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

function mockCustomFields(fields: CustomFieldOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useCustomFields).mockReturnValue({
    data: fields,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useCustomFields>)
  return refetch
}

function mockEmployees(employees: EmployeeOut[]) {
  vi.mocked(useEmployees).mockReturnValue({ data: employees, isLoading: false } as unknown as ReturnType<typeof useEmployees>)
}

function mockCreateCustomField(mutateAsync = vi.fn().mockResolvedValue(assetTag)) {
  vi.mocked(useCreateCustomField).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateCustomField>)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockCustomFields([assetTag, tshirtSize])
  mockEmployees([
    employee({ id: 'e1', custom: { asset_tag: 'LT-001', tshirt_size: 'M' } }),
    employee({ id: 'e2', custom: {} }),
  ])
  mockCreateCustomField()
}

function renderCustomFields() {
  return render(
    <ToastProvider>
      <CustomFields />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('CustomFields', () => {
  it('renders a row per field with Code/Label/Type/Employee can edit/Filled', () => {
    mockDefaults()

    renderCustomFields()

    const table = screen.getByRole('table')
    expect(within(table).getByText('asset_tag')).toBeInTheDocument()
    expect(within(table).getByText('Laptop asset tag')).toBeInTheDocument()
    expect(within(table).getByText('Text')).toBeInTheDocument()
    expect(within(table).getByText('Choice')).toBeInTheDocument()
    expect(within(table).getByText('No')).toBeInTheDocument() // asset_tag: employee_editable false
    expect(within(table).getByText('Yes')).toBeInTheDocument() // tshirt_size: employee_editable true
    expect(within(table).getAllByText('1 / 2')).toHaveLength(2) // both fields filled by exactly 1 of 2 employees
  })

  it('exposes a column filter (not a toolbar dropdown) for Type', () => {
    mockDefaults()

    renderCustomFields()

    expect(screen.getByRole('button', { name: 'Filter Type' })).toBeInTheDocument()
    expect(screen.queryByText('Type: All')).not.toBeInTheDocument()
  })

  it('hides Add custom field without hr.customfield.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderCustomFields()

    expect(screen.queryByRole('button', { name: 'New custom field' })).not.toBeInTheDocument()
  })

  it('rows are not clickable — there is no edit or remove for a custom field', () => {
    mockDefaults()

    renderCustomFields()

    expect(screen.queryByRole('button', { name: /Laptop asset tag/ })).not.toBeInTheDocument()
    expect(screen.getAllByTestId('datagrid-row')[0]).not.toHaveAttribute('role', 'button')
  })

  describe('Add custom field', () => {
    it('submits label/key/kind to CreateCustomField and refetches on success', async () => {
      mockDefaults()
      const createMutate = mockCreateCustomField(vi.fn().mockResolvedValue(assetTag))
      const refetch = mockCustomFields([assetTag, tshirtSize])

      renderCustomFields()
      await userEvent.click(screen.getByRole('button', { name: 'New custom field' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Label'), 'Shirt size')
      await userEvent.type(within(dialog).getByLabelText('Code'), 'shirt_size')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ label: 'Shirt size', key: 'shirt_size', kind: 'string' })
      await waitFor(() => expect(refetch).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('disables Add field until label and code are set', async () => {
      mockDefaults()

      renderCustomFields()
      await userEvent.click(screen.getByRole('button', { name: 'New custom field' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Label'), 'Shirt size')
      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Code'), 'shirt_size')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('shows a Choices input only when Type is Choice, and requires at least one choice', async () => {
      mockDefaults()

      renderCustomFields()
      await userEvent.click(screen.getByRole('button', { name: 'New custom field' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).queryByLabelText('Choices')).not.toBeInTheDocument()

      await userEvent.type(within(dialog).getByLabelText('Label'), 'Shirt size')
      await userEvent.type(within(dialog).getByLabelText('Code'), 'shirt_size')
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Type' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Choice' }))

      expect(within(dialog).getByLabelText('Choices')).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()

      await userEvent.type(within(dialog).getByLabelText('Choices'), 'S{Enter}M{Enter}')
      expect(within(dialog).getByRole('button', { name: 'Save' })).not.toBeDisabled()
    })

    it('a 409 on a duplicate key shows the inline error under the Code field and keeps the panel open', async () => {
      mockDefaults()
      mockCreateCustomField(
        vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'resource.conflict', detail: 'asset_tag is taken' })),
      )

      renderCustomFields()
      await userEvent.click(screen.getByRole('button', { name: 'New custom field' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Label'), 'Laptop asset tag')
      await userEvent.type(within(dialog).getByLabelText('Code'), 'asset_tag')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

      expect(await within(dialog).findByText('asset_tag is taken')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })
})

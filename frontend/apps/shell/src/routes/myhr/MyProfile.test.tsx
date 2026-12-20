import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type CustomFieldOut, type EmployeeOut, type HrPolicyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { MyProfile } from './MyProfile'
import { useAckPolicy, useCustomFields, useMe, useMyPolicyAcks, usePolicies, useUpdateMe } from './myProfileAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./myPhoto', () => ({
  useMyPhotoUrl: () => ({ url: null }),
  useReloadMyPhoto: () => () => {},
  uploadMyPhoto: vi.fn(),
}))

vi.mock('./myProfileAdmin', async () => {
  const actual = await vi.importActual<typeof import('./myProfileAdmin')>('./myProfileAdmin')
  return {
    ...actual,
    useMe: vi.fn(),
    useUpdateMe: vi.fn(),
    useCustomFields: vi.fn(),
    usePolicies: vi.fn(),
    useAckPolicy: vi.fn(),
    useMyPolicyAcks: vi.fn(),
  }
})

function buildEmployee(overrides: Partial<EmployeeOut> = {}): EmployeeOut {
  return {
    id: 'emp-1',
    employee_no: 'EB-0007',
    user_id: 'user-1',
    first_name: 'Bilal',
    last_name: 'Ahmed',
    middle_name: '',
    preferred_name: 'Bilal',
    date_of_birth: '1994-02-14',
    gender: 'Male',
    nationality: 'Pakistani',
    email: 'bilal.ahmed@acme.com',
    personal_email: 'bilal.a@example.com',
    phone: '+92 300 555 0147',
    phone_alt: '',
    address_line1: 'House 14, Street 7',
    address_line2: '',
    city: 'Islamabad',
    region: 'ICT',
    postal_code: '44000',
    country_code: 'PK',
    emergency_name: 'Samina Ahmed',
    emergency_phone: '+92 321 555 0188',
    emergency_relationship: 'Mother',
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
    bank_ref: '••••4821',
    photo_ref: '',
    custom: { asset_tag: 'LT-0412' },
    created_at: '2022-03-01T00:00:00Z',
    updated_at: '2022-03-01T00:00:00Z',
    ...overrides,
  }
}

const assetTagField: CustomFieldOut = {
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

const shirtSizeField: CustomFieldOut = {
  id: 'cf-2',
  key: 'shirt_size',
  label: 'T-shirt size',
  kind: 'string',
  options: [],
  required: false,
  employee_editable: true,
  is_active: true,
  order: 1,
  created_at: '2026-01-01T00:00:00Z',
}

const conductPolicy: HrPolicyOut = {
  id: 'pol-1',
  code: 'COC',
  name: 'Code of conduct',
  version: 'v3',
  body: '',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

function mockMe(data: EmployeeOut | undefined, error: unknown = null) {
  vi.mocked(useMe).mockReturnValue({
    data,
    isLoading: false,
    error,
    refetch: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof useMe>)
}

function mockCustomFields(fields: CustomFieldOut[] = []) {
  vi.mocked(useCustomFields).mockReturnValue({ data: fields, isLoading: false } as unknown as ReturnType<typeof useCustomFields>)
}

function mockPolicies(policies: HrPolicyOut[] = []) {
  vi.mocked(usePolicies).mockReturnValue({ data: policies, isLoading: false } as unknown as ReturnType<typeof usePolicies>)
}

function mockUpdateMe(mutateAsync = vi.fn().mockResolvedValue(buildEmployee())) {
  vi.mocked(useUpdateMe).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useUpdateMe>)
  return mutateAsync
}

function mockAckPolicy(mutateAsync = vi.fn().mockResolvedValue({ id: 'ack-1', policy_id: 'pol-1', employee_id: 'emp-1', version: 'v3', created_at: '2026-12-01T00:00:00Z' })) {
  vi.mocked(useAckPolicy).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useAckPolicy>)
  return mutateAsync
}

function mockMyAcks(acks: Array<{ policy_id: string; version: string }> = []) {
  vi.mocked(useMyPolicyAcks).mockReturnValue({ data: acks, refetch: vi.fn().mockResolvedValue(undefined) } as unknown as ReturnType<typeof useMyPolicyAcks>)
}

function mockDefaults() {
  mockMe(buildEmployee())
  mockCustomFields([assetTagField, shirtSizeField])
  mockPolicies([conductPolicy])
  mockUpdateMe()
  mockAckPolicy()
  mockMyAcks()
}

function renderProfile() {
  return render(
    <ToastProvider>
      <MyProfile />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MyProfile', () => {
  it('renders the read-only identity, employment and contact sections', () => {
    mockDefaults()
    renderProfile()

    expect(screen.getByText('Bilal Ahmed')).toBeInTheDocument()
    expect(screen.getByText('EB-0007')).toBeInTheDocument()
    expect(screen.getByText('bilal.ahmed@acme.com')).toBeInTheDocument()
    expect(screen.getByText('Omar Farooq')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('+92 300 555 0147')).toBeInTheDocument()
    expect(screen.getByText('Samina Ahmed')).toBeInTheDocument()
    expect(screen.getByText('LT-0412')).toBeInTheDocument()
  })

  it("shows a friendly state when the caller isn't an employee (404)", () => {
    mockMe(undefined, new ApiError({ status: 404, code: 'not_found', detail: 'no employee record' }))
    mockCustomFields([])
    mockPolicies([])
    mockUpdateMe()
    mockAckPolicy()
    mockMyAcks()

    renderProfile()

    expect(screen.getByText("You don't have an employee record")).toBeInTheDocument()
  })

  describe('Edit contact details', () => {
    it('opens with only the ESS-editable subset — no org unit, bank ref, employee no or status fields', async () => {
      mockDefaults()
      renderProfile()

      await userEvent.click(screen.getByRole('button', { name: 'Edit contact details' }))
      const panel = screen.getByRole('dialog')

      expect(within(panel).getByLabelText('First name')).toBeInTheDocument()
      // "Phone" is ambiguous — the Contact section's own phone and the Emergency contact's phone
      // both use that label (matching the admin Profile edit panel's wording).
      expect(within(panel).getAllByLabelText('Phone').length).toBe(2)
      expect(within(panel).getByLabelText('Personal email')).toBeInTheDocument()
      expect(within(panel).getByLabelText('T-shirt size')).toBeInTheDocument()

      expect(within(panel).queryByLabelText('Org unit')).not.toBeInTheDocument()
      expect(within(panel).queryByLabelText('Bank reference')).not.toBeInTheDocument()
      expect(within(panel).queryByLabelText('Employee no')).not.toBeInTheDocument()
      expect(within(panel).queryByLabelText('Manager')).not.toBeInTheDocument()
      expect(within(panel).queryByLabelText('Position')).not.toBeInTheDocument()
      expect(within(panel).queryByLabelText('Laptop asset tag')).not.toBeInTheDocument()
    })

    it('saves the edited subset via UpdateMe', async () => {
      mockDefaults()
      const mutateAsync = mockUpdateMe()
      renderProfile()

      await userEvent.click(screen.getByRole('button', { name: 'Edit contact details' }))
      const panel = screen.getByRole('dialog')
      const phoneField = within(panel).getAllByLabelText('Phone')[0]!
      await userEvent.clear(phoneField)
      await userEvent.type(phoneField, '+92 300 111 2222')
      await userEvent.click(within(panel).getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
      const call = mutateAsync.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data.phone).toBe('+92 300 111 2222')
      expect(call.data).not.toHaveProperty('org_unit_id')
      expect(call.data).not.toHaveProperty('employee_no')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })
  })

  it('acknowledges a policy via AckPolicy and reflects it as acknowledged', async () => {
    mockDefaults()
    const mutateAsync = mockAckPolicy()
    renderProfile()

    await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ policyId: 'pol-1' }))
    expect(await screen.findByText('Acknowledged')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument()
  })

  it('shows a policy already acknowledged (current version) as acknowledged on load, no button', () => {
    mockDefaults()
    mockMyAcks([{ policy_id: 'pol-1', version: 'v3' }]) // persisted ack for the current version
    renderProfile()

    expect(screen.getByText('Acknowledged')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument()
  })

  it('still prompts to acknowledge when the only ack is for a prior version', () => {
    mockDefaults()
    mockMyAcks([{ policy_id: 'pol-1', version: 'v2' }]) // acked an older version → re-ask for v3
    renderProfile()

    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument()
    expect(screen.queryByText('Acknowledged')).not.toBeInTheDocument()
  })
})

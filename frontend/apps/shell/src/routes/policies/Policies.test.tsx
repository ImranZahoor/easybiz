import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type EvaluateOut, type PermissionGroupOut, type PolicyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Policies } from './Policies'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useCreatePolicy,
  useDeletePolicy,
  useEvaluatePolicy,
  useInvalidatePolicies,
  usePermissionCatalog,
  usePolicies,
  usePolicy,
  useUpdatePolicy,
} from './policyAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./policyAdmin', async () => {
  const actual = await vi.importActual<typeof import('./policyAdmin')>('./policyAdmin')
  return {
    ...actual,
    usePolicies: vi.fn(),
    usePolicy: vi.fn(),
    useCreatePolicy: vi.fn(),
    useUpdatePolicy: vi.fn(),
    useDeletePolicy: vi.fn(),
    useEvaluatePolicy: vi.fn(),
    useInvalidatePolicies: vi.fn(),
    usePermissionCatalog: vi.fn(),
  }
})

const policy1: PolicyOut = {
  id: 'policy-1',
  permission: 'core.invoice.approve',
  effect: 'allow_if',
  condition: { op: 'eq', left: { var: 'resource.status' }, right: 'draft' },
  priority: 0,
  description: 'Managers only',
  is_active: true,
}

const policy2: PolicyOut = {
  id: 'policy-2',
  permission: 'core.invoice.delete',
  effect: 'deny_if',
  condition: { op: 'eq', left: { var: 'resource.locked' }, right: true },
  priority: 5,
  description: '',
  is_active: false,
}

function mockPolicies(policies: PolicyOut[]) {
  vi.mocked(usePolicies).mockReturnValue({ data: policies, isLoading: false } as unknown as ReturnType<
    typeof usePolicies
  >)
}

function mockPolicy(policy: PolicyOut | undefined) {
  vi.mocked(usePolicy).mockReturnValue({ data: policy, isLoading: false } as unknown as ReturnType<typeof usePolicy>)
}

function mockCreatePolicy(mutateAsync = vi.fn().mockResolvedValue(policy1)) {
  vi.mocked(useCreatePolicy).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<
    typeof useCreatePolicy
  >)
  return mutateAsync
}

function mockUpdatePolicy(mutateAsync = vi.fn().mockResolvedValue(policy1)) {
  vi.mocked(useUpdatePolicy).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<
    typeof useUpdatePolicy
  >)
  return mutateAsync
}

function mockDeletePolicy(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDeletePolicy).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<
    typeof useDeletePolicy
  >)
  return mutateAsync
}

function mockEvaluatePolicy(
  mutateAsync = vi.fn().mockResolvedValue({ allowed: true, decided_by: null, reason: 'no matching policy' } satisfies EvaluateOut),
) {
  vi.mocked(useEvaluatePolicy).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<
    typeof useEvaluatePolicy
  >)
  return mutateAsync
}

function mockInvalidatePolicies(fn = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useInvalidatePolicies).mockReturnValue(fn)
  return fn
}

const catalog: PermissionGroupOut[] = [
  { module: 'core', permissions: [{ code: 'core.user.manage', description: 'Manage users' }] },
]

function mockAuth(hasPermission: (code: string) => boolean = () => false) {
  vi.mocked(useAuth).mockReturnValue({ hasPermission } as unknown as AuthContextValue)
}

function mockCatalog(data: PermissionGroupOut[] | undefined) {
  vi.mocked(usePermissionCatalog).mockReturnValue({ data } as unknown as ReturnType<typeof usePermissionCatalog>)
}

function mockDefaults() {
  mockPolicies([policy1, policy2])
  mockPolicy(undefined)
  mockCreatePolicy()
  mockUpdatePolicy()
  mockDeletePolicy()
  mockEvaluatePolicy()
  mockInvalidatePolicies()
  // Default: no catalog read → the Permission field is a free-text Input (existing tests type into it).
  mockAuth()
  mockCatalog(undefined)
}

// Policies renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderPolicies() {
  return render(
    <ToastProvider>
      <Policies />
    </ToastProvider>,
  )
}

/** Sets a controlled textarea's value directly — avoids userEvent.type's `{`/`}` chord escaping. */
function setTextAreaValue(element: HTMLElement, value: string) {
  fireEvent.change(element, { target: { value } })
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Policies', () => {
  it('renders a row per policy with name/effect chip/action/when, flagging inactive', () => {
    mockDefaults()

    renderPolicies()

    const rows = screen.getAllByTestId('datagrid-row')
    expect(rows).toHaveLength(2)

    expect(within(rows[0]!).getByText('Managers only')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Allow')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('core.invoice.approve')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('resource.status = "draft"')).toBeInTheDocument()
    expect(within(rows[0]!).queryByText('Inactive')).not.toBeInTheDocument()

    // No description — the name cell falls back to the permission, which the action cell
    // also shows, so the same text legitimately appears twice in this row.
    expect(within(rows[1]!).getAllByText('core.invoice.delete')).toHaveLength(2)
    expect(within(rows[1]!).getByText('Deny')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('resource.locked = true')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Inactive')).toBeInTheDocument()
  })

  it('New policy opens a create SidePanel with no Active toggle', async () => {
    mockDefaults()

    renderPolicies()
    await userEvent.click(screen.getByRole('button', { name: 'New policy' }))

    const panel = screen.getByRole('dialog')
    expect(within(panel).getByText('New policy')).toBeInTheDocument()
    expect(within(panel).getByLabelText('Permission')).toHaveValue('')
    expect(within(panel).queryByRole('checkbox', { name: 'Active' })).not.toBeInTheDocument()
    expect(within(panel).getByText('New policies start active.')).toBeInTheDocument()
  })

  it('Save creates the policy with the built condition tree', async () => {
    mockDefaults()
    const createMutate = mockCreatePolicy()

    renderPolicies()
    await userEvent.click(screen.getByRole('button', { name: 'New policy' }))
    const panel = screen.getByRole('dialog')

    await userEvent.type(within(panel).getByLabelText('Permission'), 'core.invoice.approve')

    await userEvent.click(within(panel).getByRole('combobox', { name: 'Effect' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Deny' }))

    await userEvent.clear(within(panel).getByLabelText('Left path'))
    await userEvent.type(within(panel).getByLabelText('Left path'), 'status')
    await userEvent.type(within(panel).getByLabelText('Right value'), 'draft')

    await userEvent.click(within(panel).getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(createMutate).toHaveBeenCalled())
    const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(call.data).toEqual({
      permission: 'core.invoice.approve',
      effect: 'deny_if',
      condition: { op: 'eq', left: { var: 'resource.status' }, right: 'draft' },
      priority: 0,
      description: '',
    })
  })

  it('offers a permission picker from the catalog when core.role.read is held', async () => {
    mockDefaults()
    mockAuth((code) => code === 'core.role.read')
    mockCatalog(catalog)
    const createMutate = mockCreatePolicy()

    renderPolicies()
    await userEvent.click(screen.getByRole('button', { name: 'New policy' }))
    const panel = screen.getByRole('dialog')

    // The Permission field is a Select (combobox), not a free-text input.
    expect(within(panel).queryByRole('textbox', { name: 'Permission' })).not.toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('combobox', { name: 'Permission' }))
    await userEvent.click(await screen.findByRole('option', { name: /core\.user\.manage/ }))

    await userEvent.clear(within(panel).getByLabelText('Left path'))
    await userEvent.type(within(panel).getByLabelText('Left path'), 'status')
    await userEvent.type(within(panel).getByLabelText('Right value'), 'draft')
    await userEvent.click(within(panel).getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(createMutate).toHaveBeenCalled())
    const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(call.data.permission).toBe('core.user.manage')
  })

  it('a validation error on the condition blocks Save with an inline message', async () => {
    mockDefaults()
    const createMutate = mockCreatePolicy()

    renderPolicies()
    await userEvent.click(screen.getByRole('button', { name: 'New policy' }))
    const panel = screen.getByRole('dialog')
    await userEvent.type(within(panel).getByLabelText('Permission'), 'core.invoice.approve')

    // Clearing the left var's path makes the leaf invalid (empty sub-path).
    await userEvent.clear(within(panel).getByLabelText('Left path'))
    expect(await within(panel).findByRole('alert')).toHaveTextContent(/var path must be/)

    await userEvent.click(within(panel).getByRole('button', { name: 'Create' }))
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('edit loads the policy and PATCHes only the changed field', async () => {
    mockDefaults()
    mockPolicy(policy1)
    const updateMutate = mockUpdatePolicy()

    renderPolicies()
    const rows = screen.getAllByTestId('datagrid-row')
    await userEvent.click(rows[0]!)

    const panel = screen.getByRole('dialog')
    expect(within(panel).getByLabelText('Permission')).toHaveValue('core.invoice.approve')
    expect(within(panel).getByRole('checkbox', { name: 'Active' })).toBeChecked()

    await userEvent.clear(within(panel).getByLabelText('Description'))
    await userEvent.type(within(panel).getByLabelText('Description'), 'Managers and above')
    await userEvent.click(within(panel).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updateMutate).toHaveBeenCalledWith({
        policyId: 'policy-1',
        data: { description: 'Managers and above' },
      }),
    )
  })

  it('Delete… confirms then calls DeletePolicy', async () => {
    mockDefaults()
    mockPolicy(policy1)
    const deleteMutate = mockDeletePolicy()

    renderPolicies()
    const rows = screen.getAllByTestId('datagrid-row')
    await userEvent.click(rows[0]!)
    const panel = screen.getByRole('dialog')

    await userEvent.click(within(panel).getByRole('button', { name: 'Delete…' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() => expect(deleteMutate).toHaveBeenCalledWith({ policyId: 'policy-1' }))
  })

  describe('Decision tester', () => {
    it('posts permission/subject/resource/context and renders allowed/decided_by/reason', async () => {
      mockDefaults()
      const evaluateMutate = mockEvaluatePolicy(
        vi
          .fn()
          .mockResolvedValue({ allowed: true, decided_by: 'policy-1', reason: 'matched allow_if' } satisfies EvaluateOut),
      )

      renderPolicies()
      await userEvent.click(screen.getByRole('button', { name: 'Test decision' }))
      const panel = screen.getByRole('dialog')

      await userEvent.type(within(panel).getByLabelText('Permission'), 'core.invoice.approve')
      setTextAreaValue(within(panel).getByLabelText('Subject (JSON)'), '{"role": "manager"}')
      setTextAreaValue(within(panel).getByLabelText('Resource (JSON)'), '{"status": "draft"}')

      await userEvent.click(within(panel).getByRole('button', { name: 'Run test' }))

      await waitFor(() =>
        expect(evaluateMutate).toHaveBeenCalledWith({
          data: {
            permission: 'core.invoice.approve',
            subject: { role: 'manager' },
            resource: { status: 'draft' },
            context: {},
          },
        }),
      )

      expect(await within(panel).findByText('Allowed')).toBeInTheDocument()
      expect(within(panel).getByText('Decided by: policy-1')).toBeInTheDocument()
      expect(within(panel).getByText('matched allow_if')).toBeInTheDocument()
      expect(within(panel).getByText(/Tests policy rules \(ABAC\) only/)).toBeInTheDocument()
    })

    it('rejects a non-object subject client-side without calling EvaluatePolicy', async () => {
      mockDefaults()
      const evaluateMutate = mockEvaluatePolicy()

      renderPolicies()
      await userEvent.click(screen.getByRole('button', { name: 'Test decision' }))
      const panel = screen.getByRole('dialog')

      await userEvent.type(within(panel).getByLabelText('Permission'), 'core.invoice.approve')
      setTextAreaValue(within(panel).getByLabelText('Subject (JSON)'), '["not", "an", "object"]')

      await userEvent.click(within(panel).getByRole('button', { name: 'Run test' }))

      expect(await within(panel).findByRole('alert')).toHaveTextContent('Subject must be a JSON object')
      expect(evaluateMutate).not.toHaveBeenCalled()
    })
  })
})

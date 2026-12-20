import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@easybiz/ui'
import { WorkflowEditor } from './WorkflowEditor'
import {
  useCreateWorkflowDefinition,
  useDeleteWorkflowDefinition,
  useUpdateWorkflowDefinition,
  useWorkflowDefinition,
  useWorkflowRequestTypes,
} from './workflowAdmin'
import { useRoles } from '../roles/roleAdmin'
import { useUsers } from '../users/userAdmin'

const navigateMock = vi.fn()
let params: Record<string, string> = {}

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock, useParams: () => params }
})
vi.mock('./workflowAdmin', async () => {
  const actual = await vi.importActual<typeof import('./workflowAdmin')>('./workflowAdmin')
  return {
    ...actual,
    useWorkflowDefinition: vi.fn(),
    useWorkflowRequestTypes: vi.fn(),
    useCreateWorkflowDefinition: vi.fn(),
    useUpdateWorkflowDefinition: vi.fn(),
    useDeleteWorkflowDefinition: vi.fn(),
  }
})
vi.mock('../roles/roleAdmin', async () => ({ useRoles: vi.fn() }))
vi.mock('../users/userAdmin', async () => ({ useUsers: vi.fn() }))

function mutation(spy: ReturnType<typeof vi.fn>) {
  return { mutateAsync: spy, isPending: false } as unknown as never
}

function setup({ existing }: { existing?: unknown } = {}) {
  vi.mocked(useWorkflowDefinition).mockReturnValue({ data: existing, isLoading: false } as unknown as ReturnType<typeof useWorkflowDefinition>)
  vi.mocked(useWorkflowRequestTypes).mockReturnValue({ data: [
    { request_type: 'hr.leave', context_keys: ['working_days', 'employee_name'] },
    { request_type: 'timesheets.entry', context_keys: ['hours'] },
  ] } as unknown as ReturnType<typeof useWorkflowRequestTypes>)
  vi.mocked(useRoles).mockReturnValue({ data: [{ id: 'r1', name: 'hr_manager', description: '', is_system: false, permissions: [] }] } as unknown as ReturnType<typeof useRoles>)
  vi.mocked(useUsers).mockReturnValue({ data: [{ id: 'u1', email: 'mgr@acme.test', roles: [] }] } as unknown as ReturnType<typeof useUsers>)
  const create = vi.fn().mockResolvedValue({})
  const update = vi.fn().mockResolvedValue({})
  const del = vi.fn().mockResolvedValue({})
  vi.mocked(useCreateWorkflowDefinition).mockReturnValue(mutation(create))
  vi.mocked(useUpdateWorkflowDefinition).mockReturnValue(mutation(update))
  vi.mocked(useDeleteWorkflowDefinition).mockReturnValue(mutation(del))
  return { create, update, del }
}

function renderEditor() {
  return render(
    <ToastProvider>
      <WorkflowEditor />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  params = {}
})

describe('WorkflowEditor — create', () => {
  it('saves a new definition with a default employee-manager step and empty condition', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    await userEvent.type(screen.getByPlaceholderText('Leave approval'), 'Leave approval')
    await userEvent.type(screen.getByPlaceholderText('Manager'), 'Manager')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    const { data } = create.mock.calls[0]![0]
    expect(data).toMatchObject({ request_type: 'hr.leave', name: 'Leave approval', is_active: true, auto_approve_when_no_step: false })
    expect(data.steps).toHaveLength(1)
    expect(data.steps[0]).toMatchObject({ order: 1, name: 'Manager', approver_type: 'employee_manager', approver_ref: '', condition: {}, rule: 'all_of', min_approvals: 1, on_empty: 'block', require_context: [] })
    expect(navigateMock).toHaveBeenCalledWith('/workflows')
  })

  it('sends approver_ref = the role NAME when the approver is a role', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    await userEvent.click(screen.getByLabelText('Step 1 approver type'))
    await userEvent.click(await screen.findByRole('option', { name: 'Role' }))
    await userEvent.click(screen.getByLabelText('Step 1 role'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr_manager' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0]![0].data.steps[0]).toMatchObject({ approver_type: 'role', approver_ref: 'hr_manager' })
  })

  it('serializes a context routing condition when the step condition toggle is on', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    await userEvent.click(screen.getByLabelText('Step 1 add routing condition'))
    // The seeded leaf starts at `context.` (empty path, so invalid) — fill a real context key.
    await userEvent.type(screen.getByLabelText('Left path'), 'working_days')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0]![0].data.steps[0].condition).toMatchObject({ op: 'eq', left: { var: 'context.working_days' } })
  })

  it('clears a stale approver_ref when the approver type changes (no role name saved under user)', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    await userEvent.click(screen.getByLabelText('Step 1 approver type'))
    await userEvent.click(await screen.findByRole('option', { name: 'Role' }))
    await userEvent.click(screen.getByLabelText('Step 1 role'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr_manager' }))
    // Switch to user WITHOUT reselecting — the stale role name must not survive.
    await userEvent.click(screen.getByLabelText('Step 1 approver type'))
    await userEvent.click(await screen.findByRole('option', { name: 'User' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0]![0].data.steps[0]).toMatchObject({ approver_type: 'user', approver_ref: '' })
  })

  it('offers the request type context keys as the required-context pick-list', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    // hr.leave's context keys appear as checkboxes; pick one.
    await userEvent.click(screen.getByRole('checkbox', { name: 'working_days' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0]![0].data.steps[0].require_context).toEqual(['working_days'])
  })

  it('blocks saving when a routing condition is left incomplete (empty var path)', async () => {
    params = {}
    const { create } = setup()
    renderEditor()

    await userEvent.click(screen.getByLabelText('Request type'))
    await userEvent.click(await screen.findByRole('option', { name: 'hr.leave' }))
    await userEvent.click(screen.getByLabelText('Step 1 add routing condition'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(create).not.toHaveBeenCalled()
  })
})

describe('WorkflowEditor — edit', () => {
  const existing = {
    id: 'def-77',
    request_type: 'hr.leave',
    name: 'Leave approval',
    is_active: true,
    auto_approve_when_no_step: false,
    steps: [{ id: 's1', order: 1, name: 'Manager', condition: {}, approver_type: 'employee_manager', approver_ref: '', fallback_role: 'hr_manager', rule: 'all_of', min_approvals: 1, on_empty: 'block', require_context: [] }],
  }

  it('loads an existing definition and updates it on save', async () => {
    params = { id: 'def-77' }
    const { update } = setup({ existing })
    renderEditor()

    expect(await screen.findByDisplayValue('Leave approval')).toBeInTheDocument()
    // The request type is locked when editing an existing definition.
    expect(screen.getByDisplayValue('hr.leave')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update.mock.calls[0]![0]).toMatchObject({ definitionId: 'def-77' })
  })
})

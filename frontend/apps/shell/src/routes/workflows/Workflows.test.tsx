import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DefinitionOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Workflows } from './Workflows'
import { useWorkflowDefinitions } from './workflowAdmin'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./workflowAdmin', async () => {
  const actual = await vi.importActual<typeof import('./workflowAdmin')>('./workflowAdmin')
  return { ...actual, useWorkflowDefinitions: vi.fn() }
})

function def(overrides: Partial<DefinitionOut>): DefinitionOut {
  return {
    id: 'def-1',
    request_type: 'hr.leave',
    name: 'Leave approval',
    is_active: true,
    auto_approve_when_no_step: false,
    steps: [{ id: 's1', order: 1, name: 'Manager', condition: {}, approver_type: 'employee_manager', approver_ref: '', fallback_role: 'hr_manager', rule: 'all_of', min_approvals: 1, on_empty: 'block', require_context: [] }],
    ...overrides,
  }
}

function mockDefs(defs: DefinitionOut[]) {
  vi.mocked(useWorkflowDefinitions).mockReturnValue({ data: defs, isLoading: false } as unknown as ReturnType<typeof useWorkflowDefinitions>)
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Workflows list', () => {
  it('renders a row per definition with request type, name, step count, status', () => {
    mockDefs([def({}), def({ id: 'def-2', request_type: 'timesheets.entry', name: 'Timesheet approval', is_active: false })])
    render(<Workflows />)
    expect(screen.getByText('hr.leave')).toBeInTheDocument()
    expect(screen.getByText('Leave approval')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entry')).toBeInTheDocument()
    const inactiveRow = screen.getByText('Timesheet approval').closest('tr') as HTMLElement
    expect(within(inactiveRow).getByText('Inactive')).toBeInTheDocument()
  })

  it('navigates to the editor for a new workflow', async () => {
    mockDefs([def({})])
    render(<Workflows />)
    await userEvent.click(screen.getByRole('button', { name: 'New workflow' }))
    expect(navigateMock).toHaveBeenCalledWith('/workflows/new')
  })

  it('navigates to a definition on row click', async () => {
    mockDefs([def({ id: 'def-9' })])
    render(<Workflows />)
    await userEvent.click(screen.getByText('Leave approval'))
    expect(navigateMock).toHaveBeenCalledWith('/workflows/def-9')
  })
})

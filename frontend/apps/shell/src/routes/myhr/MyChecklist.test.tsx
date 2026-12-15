import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type ChecklistRunOut, type EmployeeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { MyChecklist } from './MyChecklist'
import { useCompleteMyChecklistItem, useMe, useMyChecklists } from './myChecklistAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./myChecklistAdmin', async () => {
  const actual = await vi.importActual<typeof import('./myChecklistAdmin')>('./myChecklistAdmin')
  return { ...actual, useMe: vi.fn(), useMyChecklists: vi.fn(), useCompleteMyChecklistItem: vi.fn() }
})

const run: ChecklistRunOut = {
  id: 'run-1',
  employee_id: 'emp-1',
  template_id: 'tpl-1',
  trigger: 'onboarding',
  status: 'open',
  created_at: '2026-12-01T00:00:00Z',
  items: [
    { id: 'it-1', run_id: 'run-1', order: 0, label: 'Collect ID', assignee_role: 'HR', status: 'done', completed_by: 'u1', completed_at: '2026-12-02T00:00:00Z' },
    { id: 'it-2', run_id: 'run-1', order: 1, label: 'Order laptop', assignee_role: 'IT', status: 'pending', completed_by: null, completed_at: null },
  ],
}

function mockMe(data: EmployeeOut | undefined, error: unknown = null) {
  vi.mocked(useMe).mockReturnValue({ data, isLoading: false, error } as unknown as ReturnType<typeof useMe>)
}

function mockRuns(runs: ChecklistRunOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useMyChecklists).mockReturnValue({ data: runs, isLoading: false, refetch } as unknown as ReturnType<typeof useMyChecklists>)
  return refetch
}

function mockComplete(mutateAsync = vi.fn().mockResolvedValue({})) {
  vi.mocked(useCompleteMyChecklistItem).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCompleteMyChecklistItem>)
  return mutateAsync
}

function renderScreen() {
  return render(
    <ToastProvider>
      <MyChecklist />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MyChecklist', () => {
  it('lists the run’s items with a Done badge for completed and a Mark-done button for pending', () => {
    mockMe({ id: 'emp-1' } as EmployeeOut)
    mockRuns([run])
    mockComplete()

    renderScreen()

    expect(screen.getByText('Onboarding checklist')).toBeInTheDocument()
    expect(screen.getByText('Collect ID')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument() // the completed item
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeInTheDocument() // the pending item
  })

  it('completes the caller’s own pending item via CompleteMyChecklistItem', async () => {
    mockMe({ id: 'emp-1' } as EmployeeOut)
    mockRuns([run])
    const mutateAsync = mockComplete()

    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Mark done' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ runId: 'run-1', itemId: 'it-2' }))
  })

  it('shows the no-employee-record state on a 404', () => {
    mockMe(undefined, new ApiError({ status: 404, code: 'not_found', detail: 'no employee record' }))
    mockRuns([])
    mockComplete()

    renderScreen()

    expect(screen.getByText("You don't have an employee record")).toBeInTheDocument()
  })

  it('shows an empty state when the employee has no checklists', () => {
    mockMe({ id: 'emp-1' } as EmployeeOut)
    mockRuns([])
    mockComplete()

    renderScreen()

    expect(screen.getByText('No checklists')).toBeInTheDocument()
  })
})

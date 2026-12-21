import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type RunOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Approvals } from './Approvals'
import { useRuns } from './payrollAdmin'
import { useActOnTask, useMyTasks } from '../../app/workflowTasks'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return { ...actual, useRuns: vi.fn() }
})

vi.mock('../../app/workflowTasks', async () => {
  const actual = await vi.importActual<typeof import('../../app/workflowTasks')>('../../app/workflowTasks')
  return { ...actual, useMyTasks: vi.fn(), useActOnTask: vi.fn() }
})

afterEach(cleanup)

function run(id: string, number: string): RunOut {
  return {
    id, number, pay_group_id: 'g1', pay_group_code: 'monthly', period_start: '2026-11-01', period_end: '2026-11-30',
    status: 'pending_approval', employee_count: 3, gross: '150000.00', total_deductions: '9000.00', net: '141000.00',
    paid_at: null, approval_request_id: 'req-' + id,
  }
}

it('shows only runs assigned to the viewer (SoD hides own runs)', () => {
  setupVirtualizerStub()
  ;(useRuns as Mock).mockReturnValue({ data: [run('A', 'PR-A'), run('B', 'PR-B')], isLoading: false, refetch: vi.fn() })
  ;(useMyTasks as Mock).mockReturnValue({ data: [{ id: 't1', entity_id: 'A' }], refetch: vi.fn() })
  ;(useActOnTask as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  render(<ToastProvider><Approvals /></ToastProvider>)
  expect(screen.getByText('PR-A')).toBeInTheDocument()
  expect(screen.queryByText('PR-B')).not.toBeInTheDocument()
})

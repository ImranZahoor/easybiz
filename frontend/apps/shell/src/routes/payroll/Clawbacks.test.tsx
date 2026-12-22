import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type ClawbackOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Clawbacks } from './Clawbacks'
import { useAuth } from '../../auth/AuthContext'
import { useApproveClawback, useCancelClawback, useClawbacks } from './payrollAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizModulesHrApiListEmployees: () => ({ data: [{ id: 'e1', employee_no: 'E1', first_name: 'Ada', last_name: 'L' }] }) }
})
vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return { ...actual, useClawbacks: vi.fn(), useApproveClawback: vi.fn(), useCancelClawback: vi.fn() }
})

afterEach(cleanup)

const cb: ClawbackOut = {
  id: 'c1', number: 'CB-2026-0001', employee_id: 'e1', source_payslip_id: 'p1', amount: '10000.0000',
  instalment: '0.0000', balance: '10000.0000', currency: 'PKR', status: 'pending_approval', note: '',
}

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useClawbacks as Mock).mockReturnValue({ data: [cb], isLoading: false, refetch: vi.fn() })
  ;(useApproveClawback as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useCancelClawback as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists clawbacks with an Approve action when manage is granted', () => {
  setup(true)
  render(<ToastProvider><Clawbacks /></ToastProvider>)
  expect(screen.getByText('CB-2026-0001')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
})

it('hides actions without manage', () => {
  setup(false)
  render(<ToastProvider><Clawbacks /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
})

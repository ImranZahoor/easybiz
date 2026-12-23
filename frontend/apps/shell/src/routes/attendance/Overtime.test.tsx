import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type OvertimeDayOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Overtime } from './Overtime'
import { useAuth } from '../../auth/AuthContext'
import { useApproveOvertime, useOvertime, useRejectOvertime } from './attendanceAdmin'
import { useEmployeeNames } from './useEmployeeNames'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./attendanceAdmin', async () => {
  const actual = await vi.importActual<typeof import('./attendanceAdmin')>('./attendanceAdmin')
  return { ...actual, useOvertime: vi.fn(), useApproveOvertime: vi.fn(), useRejectOvertime: vi.fn() }
})
vi.mock('./useEmployeeNames', () => ({ useEmployeeNames: vi.fn() }))

afterEach(cleanup)

const day: OvertimeDayOut = {
  id: 'ot1', employee_id: 'e1', work_date: '2026-11-02', overtime_minutes: 120,
  overtime_status: 'pending', approved_overtime_minutes: 0, approved_by: null,
}

function setup(canApprove = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canApprove })
  ;(useOvertime as Mock).mockReturnValue({ data: [day], isLoading: false, refetch: vi.fn() })
  ;(useApproveOvertime as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useRejectOvertime as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useEmployeeNames as Mock).mockReturnValue((id: string) => (id === 'e1' ? 'E1 — Demo Person' : id))
}

it('renders overtime days with employee name, hours and status', () => {
  setup(true)
  render(<ToastProvider><Overtime /></ToastProvider>)
  expect(screen.getByText('E1 — Demo Person')).toBeInTheDocument()
  expect(screen.getByText('2.00h')).toBeInTheDocument()
  expect(screen.getByText('pending')).toBeInTheDocument()
})

it('exposes row selection for approvers', () => {
  setup(true)
  render(<ToastProvider><Overtime /></ToastProvider>)
  expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(0)
})

it('hides selection without the approve permission', () => {
  setup(false)
  render(<ToastProvider><Overtime /></ToastProvider>)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})

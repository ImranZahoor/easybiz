import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type EmployeeShiftOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Roster } from './Roster'
import { useAuth } from '../../auth/AuthContext'
import {
  useAssignShift,
  useDeleteEmployeeShift,
  useEmployeeShifts,
  useShifts,
  useUpdateEmployeeShift,
} from './attendanceAdmin'
import { useEasybizModulesHrApiListEmployees } from '@easybiz/api-client'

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
  return {
    ...actual, useShifts: vi.fn(), useEmployeeShifts: vi.fn(),
    useAssignShift: vi.fn(), useUpdateEmployeeShift: vi.fn(), useDeleteEmployeeShift: vi.fn(),
  }
})
vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizModulesHrApiListEmployees: vi.fn() }
})

afterEach(cleanup)

const rows: EmployeeShiftOut[] = [
  { id: 'a2', employee_id: 'e1', shift_id: 's2', shift_code: 'night', shift_name: 'Night', effective_from: '2026-06-01', effective_to: null },
  { id: 'a1', employee_id: 'e1', shift_id: 's1', shift_code: 'day', shift_name: 'Day 9-5', effective_from: '2026-01-01', effective_to: '2026-05-31' },
]

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useShifts as Mock).mockReturnValue({ data: [] })
  ;(useEasybizModulesHrApiListEmployees as Mock).mockReturnValue({ data: [{ id: 'e1', employee_no: 'E1', first_name: 'A', last_name: 'B' }] })
  ;(useEmployeeShifts as Mock).mockReturnValue({ data: rows, isFetching: false, refetch: vi.fn() })
  ;(useAssignShift as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateEmployeeShift as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useDeleteEmployeeShift as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists all assignments with a filterable employee column and an Assign button', () => {
  setup(true)
  render(<ToastProvider><Roster /></ToastProvider>)
  expect(screen.getAllByText('E1 — A B').length).toBe(2)  // employee column, one per assignment row
  expect(screen.getByText('Night')).toBeInTheDocument()
  expect(screen.getByText('ongoing')).toBeInTheDocument()   // the open (current) assignment
  expect(screen.getByRole('button', { name: 'Assign / change shift' })).toBeInTheDocument()
})

it('hides manage actions without permission', () => {
  setup(false)
  render(<ToastProvider><Roster /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Assign / change shift' })).not.toBeInTheDocument()
  expect(screen.getByText('Night')).toBeInTheDocument()
})

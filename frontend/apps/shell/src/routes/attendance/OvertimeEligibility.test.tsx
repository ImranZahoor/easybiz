import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { OvertimeEligibility } from './OvertimeEligibility'
import { useOvertimeEligibility, useSetOvertimeEligibility } from './attendanceAdmin'
import {
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizModulesHrApiListEmployees,
} from '@easybiz/api-client'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./attendanceAdmin', async () => {
  const actual = await vi.importActual<typeof import('./attendanceAdmin')>('./attendanceAdmin')
  return { ...actual, useOvertimeEligibility: vi.fn(), useSetOvertimeEligibility: vi.fn() }
})
vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return {
    ...actual,
    useEasybizCoreApiCoreRoutesListOrgUnits: vi.fn(),
    useEasybizModulesHrApiListEmployees: vi.fn(),
  }
})

afterEach(cleanup)

function setup() {
  setupVirtualizerStub()
  ;(useOvertimeEligibility as Mock).mockReturnValue({
    data: {
      departments: [], employees: [],
      grades: [{ key: 'manager', eligible: false }],
      grades_in_use: ['manager', 'worker'],
    },
    isLoading: false, refetch: vi.fn(),
  })
  ;(useSetOvertimeEligibility as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useEasybizCoreApiCoreRoutesListOrgUnits as Mock).mockReturnValue({ data: [{ id: 'o1', name: 'Production' }] })
  ;(useEasybizModulesHrApiListEmployees as Mock).mockReturnValue({ data: [{ id: 'e1', employee_no: 'E1', first_name: 'A', last_name: 'B' }] })
}

it('shows grade, department and employee eligibility overviews', () => {
  setup()
  render(<ToastProvider><OvertimeEligibility /></ToastProvider>)
  expect(screen.getByText('By designation / grade')).toBeInTheDocument()
  expect(screen.getByText('worker')).toBeInTheDocument()       // a grade-in-use row
  expect(screen.getByText('Production')).toBeInTheDocument()    // a department row
  expect(screen.getByText('E1 — A B')).toBeInTheDocument()      // an employee row
})

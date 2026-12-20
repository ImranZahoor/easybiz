import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import type { DocumentOut, EmployeeOut, ProbationRowOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Compliance } from './Compliance'
import { useEmployees } from './employeeAdmin'
import { useDocumentsExpiring, useProbationEnding } from './complianceAdmin'

vi.mock('./employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./employeeAdmin')>('./employeeAdmin')
  return { ...actual, useEmployees: vi.fn() }
})

vi.mock('./complianceAdmin', async () => {
  const actual = await vi.importActual<typeof import('./complianceAdmin')>('./complianceAdmin')
  return { ...actual, useDocumentsExpiring: vi.fn(), useProbationEnding: vi.fn() }
})

const ayesha: EmployeeOut = {
  id: 'emp-1',
  employee_no: 'EB-0014',
  user_id: null,
  first_name: 'Ayesha',
  last_name: 'Khan',
  middle_name: '',
  preferred_name: '',
  date_of_birth: null,
  gender: '',
  nationality: '',
  email: '',
  personal_email: '',
  phone: '',
  phone_alt: '',
  address_line1: '',
  address_line2: '',
  city: '',
  region: '',
  postal_code: '',
  country_code: '',
  emergency_name: '',
  emergency_phone: '',
  emergency_relationship: '',
  org_unit_id: null,
  position_id: null,
  manager_id: null,
  manager: null,
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'active',
  hire_date: '2024-01-01',
  termination_date: null,
  probation_end: null,
  bank_ref: '',
  photo_ref: '',
  custom: {},
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
}

/** `YYYY-MM-DD` for a date `offsetDays` from right now — keeps the expired/upcoming fixtures
 *  correct regardless of the machine's real clock, without touching fake timers (which would
 *  fight `userEvent`'s own timers in the override test below). */
function isoDateOffsetFromToday(offsetDays: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

const expiredPermit: DocumentOut = {
  id: 'doc-1',
  employee_id: 'emp-1',
  kind: 'Permit',
  name: 'Work permit',
  issued_date: isoDateOffsetFromToday(-700),
  expiry_date: isoDateOffsetFromToday(-3),
  file_ref: '',
  created_at: '2024-12-08T00:00:00Z',
}

const upcomingLicence: DocumentOut = {
  id: 'doc-2',
  employee_id: 'emp-1',
  kind: 'Licence',
  name: 'Forklift licence',
  issued_date: isoDateOffsetFromToday(-1000),
  expiry_date: isoDateOffsetFromToday(5),
  file_ref: '',
  created_at: '2023-12-13T00:00:00Z',
}

const farahProbation: ProbationRowOut = {
  employee_id: 'emp-2',
  name: 'Farah Naeem',
  probation_end: isoDateOffsetFromToday(3),
}

function mockEmployees(employees: EmployeeOut[]) {
  vi.mocked(useEmployees).mockReturnValue({ data: employees, isLoading: false } as unknown as ReturnType<typeof useEmployees>)
}

function mockExpiring(documents: DocumentOut[]) {
  vi.mocked(useDocumentsExpiring).mockReturnValue({
    data: documents,
    isLoading: false,
  } as unknown as ReturnType<typeof useDocumentsExpiring>)
}

function mockProbation(rows: ProbationRowOut[]) {
  vi.mocked(useProbationEnding).mockReturnValue({
    data: rows,
    isLoading: false,
  } as unknown as ReturnType<typeof useProbationEnding>)
}

function mockDefaults() {
  mockEmployees([ayesha])
  mockExpiring([expiredPermit, upcomingLicence])
  mockProbation([farahProbation])
}

function renderCompliance() {
  return render(<Compliance />)
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Compliance', () => {
  it('renders expiring-document rows with the employee name resolved and a status', () => {
    mockDefaults()

    renderCompliance()

    const tables = screen.getAllByRole('table')
    const documentsTable = tables[0]!
    expect(within(documentsTable).getAllByText('Ayesha Khan').length).toBeGreaterThan(0)
    expect(within(documentsTable).getByText('Work permit')).toBeInTheDocument()
    expect(within(documentsTable).getByText('Forklift licence')).toBeInTheDocument()
    // Past expiry -> the shared "Expired" status chip.
    expect(within(documentsTable).getByText('Expired')).toBeInTheDocument()
    // Future expiry -> "in N days".
    expect(within(documentsTable).getByText(/^in \d+ days?$/)).toBeInTheDocument()
  })

  it('renders probation-ending rows using the row-supplied name directly (no lookup)', () => {
    mockDefaults()

    renderCompliance()

    const tables = screen.getAllByRole('table')
    const probationTable = tables[1]!
    expect(within(probationTable).getByText('Farah Naeem')).toBeInTheDocument()
  })

  it('exposes a column filter for Kind, not a toolbar dropdown', () => {
    mockDefaults()

    renderCompliance()

    expect(screen.getByRole('button', { name: 'Filter Kind' })).toBeInTheDocument()
    expect(screen.queryByText('Kind: All')).not.toBeInTheDocument()
  })

  it('omits within_days by default for the expiring-documents query (tenant default)', () => {
    mockDefaults()

    renderCompliance()

    expect(useDocumentsExpiring).toHaveBeenCalledWith(undefined)
  })

  it('omits within_days for the probation-ending query (API default)', () => {
    mockDefaults()

    renderCompliance()

    expect(useProbationEnding).toHaveBeenCalledWith(undefined)
  })

  it('narrows via a Status column filter, not a toolbar within-days input', () => {
    mockDefaults()

    renderCompliance()

    expect(screen.getByRole('button', { name: 'Filter Status' })).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton', { name: 'Documents within' })).not.toBeInTheDocument()
    expect(screen.queryByRole('spinbutton', { name: 'Probation ending within' })).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no expiring documents', () => {
    mockDefaults()
    mockExpiring([])

    renderCompliance()

    expect(screen.getByText('No documents expiring')).toBeInTheDocument()
  })

  it('shows an empty state when no probations are ending', () => {
    mockDefaults()
    mockProbation([])

    renderCompliance()

    expect(screen.getByText('No probations ending soon')).toBeInTheDocument()
  })
})

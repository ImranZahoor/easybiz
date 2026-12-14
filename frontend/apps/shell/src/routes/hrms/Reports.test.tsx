import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { HeadcountRowOut, LeaveTypeOut, LeaveUtilizationRowOut, OrgUnitOut, PositionOut, TenureOut, TurnoverOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Reports } from './Reports'
import { useHeadcount, useLeaveUtilization, useOrgUnits, useTenure, useTurnover } from './reportAdmin'
import { usePositions } from './positionAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'

vi.mock('./reportAdmin', async () => {
  const actual = await vi.importActual<typeof import('./reportAdmin')>('./reportAdmin')
  return { ...actual, useHeadcount: vi.fn(), useTurnover: vi.fn(), useTenure: vi.fn(), useLeaveUtilization: vi.fn(), useOrgUnits: vi.fn() }
})

vi.mock('./positionAdmin', async () => {
  const actual = await vi.importActual<typeof import('./positionAdmin')>('./positionAdmin')
  return { ...actual, usePositions: vi.fn() }
})

vi.mock('./leaveTypeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./leaveTypeAdmin')>('./leaveTypeAdmin')
  return { ...actual, useLeaveTypes: vi.fn() }
})

const headcount: HeadcountRowOut[] = [
  { key: 'active', count: 120 },
  { key: 'terminated', count: 8 },
]
const turnover: TurnoverOut = { hires: 12, terminations: 5, net: 7 }
const tenure: TenureOut = {
  employee_count: 120,
  average_days: 1168,
  buckets: { '<1y': 30, '1-3y': 50, '3-5y': 25, '5y+': 15 },
}
const leaveUtil: LeaveUtilizationRowOut[] = [
  { leave_type_code: 'annual', total_balance: '10.00', approved_days: '5.00' },
]
const orgUnits = [{ id: 'ou1', name: 'Engineering', parent_id: null, manager: null, member_count: 0, members: [] }] as unknown as OrgUnitOut[]
const positions = [{ id: 'p1', title: 'Engineer' }] as unknown as PositionOut[]
const leaveTypes = [{ code: 'annual', name: 'Annual leave' }] as unknown as LeaveTypeOut[]

function query<T>(hook: unknown, data: T, isLoading = false) {
  vi.mocked(hook as () => unknown).mockReturnValue({ data, isLoading } as never)
}

function mockDefaults() {
  query(useHeadcount, headcount)
  query(useTurnover, turnover)
  query(useTenure, tenure)
  query(useLeaveUtilization, leaveUtil)
  query(useOrgUnits, orgUnits)
  query(usePositions, positions)
  query(useLeaveTypes, leaveTypes)
}

function renderReports() {
  return render(<Reports />)
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Reports', () => {
  it('renders the four report tabs', () => {
    mockDefaults()

    renderReports()

    expect(screen.getByRole('tab', { name: 'Headcount' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Turnover' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Tenure' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Leave use' })).toBeInTheDocument()
  })

  it('shows headcount rows with status keys resolved to labels, and a grouping control', () => {
    mockDefaults()

    renderReports()

    const table = screen.getByRole('table')
    expect(within(table).getByText('Active')).toBeInTheDocument()
    expect(within(table).getByText('Terminated')).toBeInTheDocument()
    expect(within(table).getByText('120')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Group by' })).toBeInTheDocument()
  })

  it('shows turnover figures on the Turnover tab', async () => {
    mockDefaults()

    renderReports()
    await userEvent.click(screen.getByRole('tab', { name: 'Turnover' }))

    expect(await screen.findByText('Hires')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('Exits')).toBeInTheDocument()
    expect(screen.getByText('Net change')).toBeInTheDocument()
  })

  it('shows the average tenure and bucket breakdown on the Tenure tab', async () => {
    mockDefaults()

    renderReports()
    await userEvent.click(screen.getByRole('tab', { name: 'Tenure' }))

    expect(await screen.findByText('3.2')).toBeInTheDocument()
    expect(screen.getByText('Under 1 year')).toBeInTheDocument()
    expect(screen.getByText('5+ years')).toBeInTheDocument()
  })

  it('shows leave use with the leave type resolved and entitlement derived', async () => {
    mockDefaults()

    renderReports()
    await userEvent.click(screen.getByRole('tab', { name: 'Leave use' }))

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Annual leave')).toBeInTheDocument()
    expect(within(table).getByText('15.0')).toBeInTheDocument() // entitled = 10 + 5
    expect(within(table).getByText('5.0')).toBeInTheDocument() // approved
    expect(within(table).getByText('10.0')).toBeInTheDocument() // remaining
  })
})

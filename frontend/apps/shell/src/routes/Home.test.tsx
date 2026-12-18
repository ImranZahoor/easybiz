import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ContextOut, HomeOut, TimesheetsSummaryOut } from '@easybiz/api-client'
import { useEasybizCoreApiCoreRoutesContext } from '@easybiz/api-client'
import { Home } from './Home'
import { useAuth, type AuthContextValue } from '../auth/AuthContext'
import { useHomeSummary, useTimesheetsSummary } from './home/homeData'

const navigateMock = vi.fn()

vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizCoreApiCoreRoutesContext: vi.fn() }
})

vi.mock('./home/homeData', async () => {
  const actual = await vi.importActual<typeof import('./home/homeData')>('./home/homeData')
  return { ...actual, useHomeSummary: vi.fn(), useTimesheetsSummary: vi.fn() }
})

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(false),
    ...overrides,
  })
}

function mockContext(enabledModules: string[], isLoading = false) {
  const data: ContextOut = { tenant: { name: 'Acme', slug: 'acme' }, enabled_modules: enabledModules }
  vi.mocked(useEasybizCoreApiCoreRoutesContext).mockReturnValue({
    data,
    isLoading,
  } as unknown as ReturnType<typeof useEasybizCoreApiCoreRoutesContext>)
}

function mockHome(data: Partial<HomeOut>, isLoading = false) {
  const full: HomeOut = {
    users_count: null,
    modules_enabled: 1,
    modules_total: 1,
    apikeys_count: null,
    recent_activity: [],
    ...data,
  }
  vi.mocked(useHomeSummary).mockReturnValue({ data: full, isLoading } as unknown as ReturnType<typeof useHomeSummary>)
}

function mockTimesheets(data: TimesheetsSummaryOut | undefined, isLoading = false) {
  vi.mocked(useTimesheetsSummary).mockReturnValue({
    data,
    isLoading,
  } as unknown as ReturnType<typeof useTimesheetsSummary>)
}

const populatedWeek: TimesheetsSummaryOut = {
  my_week: {
    start: '2026-11-23',
    end: '2026-11-29',
    total_hours: 33.5,
    draft_count: 2,
    days: [
      { date: '2026-11-23', hours: 8, draft: 0, submitted: 0, approved: 1, rejected: 0 },
      { date: '2026-11-24', hours: 7.5, draft: 0, submitted: 0, approved: 0, rejected: 1 },
      { date: '2026-11-25', hours: 6, draft: 0, submitted: 1, approved: 0, rejected: 0 },
      { date: '2026-11-26', hours: 0, draft: 1, submitted: 0, approved: 0, rejected: 0 },
      { date: '2026-11-27', hours: 0, draft: 1, submitted: 0, approved: 0, rejected: 0 },
      { date: '2026-11-28', hours: 0, draft: 0, submitted: 0, approved: 0, rejected: 0 },
      { date: '2026-11-29', hours: 0, draft: 0, submitted: 0, approved: 0, rejected: 0 },
    ],
  },
  my_rejected_count: 0,
  review: { waiting_count: 6, waiting_hours: 43, people: 5 },
}

function renderHome() {
  return render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Home', () => {
  it('renders Needs-you and Your-week for an approver with a populated week', async () => {
    mockAuth()
    mockContext(['timesheets'])
    mockHome({})
    mockTimesheets(populatedWeek)

    renderHome()

    expect(screen.getByText(/6 entries waiting for your review/)).toBeInTheDocument()
    expect(screen.getByText(/43\.0 h from 5 people/)).toBeInTheDocument()
    expect(screen.getByText('33.5 h logged')).toBeInTheDocument()
    expect(screen.getByText('Submit 2 drafts')).toBeInTheDocument()
    // 7 day cells
    expect(screen.getByText('Mon 23')).toBeInTheDocument()
    expect(screen.getByText('Sun 29')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open review queue' }))
    expect(navigateMock).toHaveBeenCalledWith('/timesheets/review')
  })

  it('renders only Your-week for a plain employee (no admin stats, no review, no activity)', () => {
    mockAuth()
    mockContext(['timesheets'])
    mockHome({ users_count: null, apikeys_count: null, recent_activity: [] })
    mockTimesheets({
      my_week: populatedWeek.my_week,
      my_rejected_count: 0,
      review: null,
    })

    renderHome()

    expect(screen.getByText('33.5 h logged')).toBeInTheDocument()
    expect(screen.queryByText('Needs you')).not.toBeInTheDocument()
    expect(screen.queryByText('Company')).not.toBeInTheDocument()
    expect(screen.queryByText('Recent activity')).not.toBeInTheDocument()
  })

  it('does not fetch the timesheets week/needs-you cards when timesheets is disabled', () => {
    mockAuth()
    mockContext([])
    mockHome({})
    mockTimesheets(undefined)

    renderHome()

    expect(useTimesheetsSummary).toHaveBeenCalledWith(false)
    expect(screen.queryByText('Needs you')).not.toBeInTheDocument()
    expect(screen.queryByText(/h logged/)).not.toBeInTheDocument()
  })

  it('shows a "Fix" nudge linking to /timesheets when my_rejected_count > 0', async () => {
    mockAuth()
    mockContext(['timesheets'])
    mockHome({})
    mockTimesheets({
      my_week: populatedWeek.my_week,
      my_rejected_count: 3,
      review: null,
    })

    renderHome()

    expect(screen.getByText('You have 3 rejected entries')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fix' }))
    expect(navigateMock).toHaveBeenCalledWith('/timesheets')
  })

  it('shows the Company and Recent-activity cards for an admin', () => {
    mockAuth()
    mockContext([])
    mockHome({
      users_count: 6,
      modules_enabled: 3,
      modules_total: 6,
      apikeys_count: 2,
      recent_activity: [
        { at: new Date().toISOString(), actor_id: 'u1', action: 'timesheets.entry.approve', entity: 'entry', entity_id: 'e1' },
      ],
    })
    mockTimesheets(undefined)

    renderHome()

    expect(screen.getByText('Users 6')).toBeInTheDocument()
    expect(screen.getByText('Modules enabled 3 of 6')).toBeInTheDocument()
    expect(screen.getByText('API keys 2')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entry.approve')).toBeInTheDocument()
  })

  it('renders a zero count stat rather than dropping it', () => {
    mockAuth()
    mockContext([])
    mockHome({ users_count: 0, modules_enabled: 0, modules_total: 6, apikeys_count: 0 })
    mockTimesheets(undefined)

    renderHome()

    expect(screen.getByText('Users 0')).toBeInTheDocument()
    expect(screen.getByText('API keys 0')).toBeInTheDocument()
  })

  it('hides the waiting line for an approver whose queue is empty', () => {
    mockAuth()
    mockContext(['timesheets'])
    mockHome({})
    mockTimesheets({
      my_week: populatedWeek.my_week,
      my_rejected_count: 0,
      review: { waiting_count: 0, waiting_hours: 0, people: 0 },
    })

    renderHome()

    expect(screen.queryByText(/waiting for your review/)).not.toBeInTheDocument()
    expect(screen.queryByText('Needs you')).not.toBeInTheDocument()
  })

  it('shows a welcome EmptyState when there is nothing to show', () => {
    mockAuth({ me: { id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false } })
    mockContext([])
    mockHome({})
    mockTimesheets(undefined)

    renderHome()

    expect(screen.getByText('Welcome to easybiz')).toBeInTheDocument()
    expect(screen.getByText('Signed in as sam@acme.test')).toBeInTheDocument()
  })

  it('shows a loading skeleton while the queries are in flight', () => {
    mockAuth()
    mockContext(['timesheets'], true)
    mockHome({}, true)
    mockTimesheets(undefined, true)

    renderHome()

    expect(screen.queryByText('Welcome to easybiz')).not.toBeInTheDocument()
    expect(screen.queryByText(/h logged/)).not.toBeInTheDocument()
  })
})

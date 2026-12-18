import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { EntryOut, ProjectOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { MyTimeGrid } from './MyTimeGrid'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useCreateEntry,
  useDeleteEntry,
  useProjects,
  useSubmitEntry,
  useUpdateEntry,
  useWeekEntries,
} from './entries'
import { mondayOf, nextMonday, weekDays } from './timeGridModel'
import { mockBreakpoint } from '../../testing/mockMatchMedia'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./entries', async () => {
  const actual = await vi.importActual<typeof import('./entries')>('./entries')
  return {
    ...actual,
    useWeekEntries: vi.fn(),
    useProjects: vi.fn(),
    useCreateEntry: vi.fn(),
    useUpdateEntry: vi.fn(),
    useDeleteEntry: vi.fn(),
    useSubmitEntry: vi.fn(),
  }
})

const VIEWER_ID = 'viewer-1'
const THIS_MONDAY = mondayOf(new Date().toISOString().slice(0, 10))
const DAYS = weekDays(THIS_MONDAY)

const project: ProjectOut = { id: 'proj-1', code: 'OPS-2026', name: 'Operations 2026', is_active: true }

function makeEntry(overrides: Partial<EntryOut> = {}): EntryOut {
  return {
    id: 'entry-1',
    user_id: VIEWER_ID,
    project_id: 'proj-1',
    user: { id: VIEWER_ID, label: 'Sam Viewer' },
    project: { id: 'proj-1', label: 'OPS-2026 — Operations 2026' },
    work_date: DAYS[1]!, // Tuesday
    hours: '3.0',
    note: '',
    status: 'draft',
    created_at: '2026-11-23T09:00:00Z',
    ...overrides,
  }
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: VIEWER_ID, email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockWeekEntries(entries: EntryOut[], overrides: Partial<ReturnType<typeof useWeekEntries>> = {}) {
  vi.mocked(useWeekEntries).mockReturnValue({
    data: entries,
    isLoading: false,
    refetch: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as ReturnType<typeof useWeekEntries>)
}

function mockProjects(projects: ProjectOut[]) {
  vi.mocked(useProjects).mockReturnValue({
    data: projects,
    isLoading: false,
  } as unknown as ReturnType<typeof useProjects>)
}

function mockCreateEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useCreateEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCreateEntry>)
  return mutateAsync
}

function mockUpdateEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useUpdateEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useUpdateEntry>)
  return mutateAsync
}

function mockDeleteEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDeleteEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useDeleteEntry>)
  return mutateAsync
}

function mockSubmitEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useSubmitEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useSubmitEntry>)
  return mutateAsync
}

function mockAll(entries: EntryOut[], projects: ProjectOut[] = [project]) {
  mockAuth()
  mockWeekEntries(entries)
  mockProjects(projects)
  const create = mockCreateEntry()
  const update = mockUpdateEntry()
  const del = mockDeleteEntry()
  const submit = mockSubmitEntry()
  return { create, update, del, submit }
}

function renderGrid() {
  return render(
    <ToastProvider>
      <MyTimeGrid />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('MyTimeGrid', () => {
  it('renders a row per visible project, 7 day columns, and a total column', () => {
    mockAll([makeEntry()])

    renderGrid()

    expect(screen.getByText('OPS-2026 — Operations 2026')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Total' })).toBeInTheDocument()
    // Mon..Sun headers.
    for (const label of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(screen.getByRole('columnheader', { name: label })).toBeInTheDocument()
    }
  })

  it('typing a value into an empty cell and blurring calls create with project_id/work_date/hours', async () => {
    const { create } = mockAll([makeEntry({ work_date: DAYS[1]! })])

    renderGrid()

    const emptyCellInput = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[2]!)}`)
    await userEvent.type(emptyCellInput, '5')
    await userEvent.tab()

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        data: expect.objectContaining({ project_id: 'proj-1', work_date: DAYS[2], hours: 5 }),
      }),
    )
  })

  it('editing a draft cell calls update with entryId + the new hours', async () => {
    const draft = makeEntry({ id: 'entry-draft', work_date: DAYS[1]!, hours: '3.0', status: 'draft' })
    const { update } = mockAll([draft])

    renderGrid()

    const input = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`)
    await userEvent.clear(input)
    await userEvent.type(input, '6')
    await userEvent.tab()

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ entryId: 'entry-draft', data: { hours: 6 } }),
    )
  })

  it('clearing a draft cell calls delete with its entryId', async () => {
    const draft = makeEntry({ id: 'entry-draft', work_date: DAYS[1]!, hours: '3.0', status: 'draft' })
    const { del } = mockAll([draft])

    renderGrid()

    const input = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`)
    await userEvent.clear(input)
    await userEvent.tab()

    await waitFor(() => expect(del).toHaveBeenCalledWith({ entryId: 'entry-draft' }))
  })

  it('renders a submitted cell as read-only (no input)', () => {
    const submitted = makeEntry({ id: 'entry-sub', work_date: DAYS[1]!, hours: '7.5', status: 'submitted' })
    mockAll([submitted])

    renderGrid()

    expect(
      screen.queryByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`),
    ).not.toBeInTheDocument()
    expect(screen.getAllByText('7.5').length).toBeGreaterThan(0)
  })

  it('"Submit N drafts" submits every draft entry in the week', async () => {
    const draftA = makeEntry({ id: 'entry-a', work_date: DAYS[1]!, status: 'draft' })
    const draftB = makeEntry({ id: 'entry-b', work_date: DAYS[2]!, status: 'draft' })
    const { submit } = mockAll([draftA, draftB])

    renderGrid()

    const submitButton = screen.getByRole('button', { name: 'Submit 2 drafts' })
    await userEvent.click(submitButton)

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
    expect(submit).toHaveBeenCalledWith({ entryId: 'entry-a' })
    expect(submit).toHaveBeenCalledWith({ entryId: 'entry-b' })
  })

  it('prev/next week buttons change the range passed to useWeekEntries', async () => {
    mockAll([])

    renderGrid()

    expect(useWeekEntries).toHaveBeenCalledWith(THIS_MONDAY, DAYS[6])

    await userEvent.click(screen.getByRole('button', { name: 'Next week' }))

    const expectedNextMonday = nextMonday(THIS_MONDAY)
    const expectedNextDays = weekDays(expectedNextMonday)
    await waitFor(() => expect(useWeekEntries).toHaveBeenCalledWith(expectedNextMonday, expectedNextDays[6]))
  })

  it('shows a rejected banner with the entry note when a cell is rejected', () => {
    const rejected = makeEntry({
      id: 'entry-rej',
      work_date: DAYS[3]!,
      status: 'rejected',
      note: 'Wrong project code',
    })
    mockAll([rejected])

    renderGrid()

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/Wrong project code/)).toBeInTheDocument()
  })

  it("clicking a draft cell's detail affordance opens its CellPanel", async () => {
    const draft = makeEntry({ id: 'entry-draft', work_date: DAYS[1]!, hours: '3.0', note: 'Some note', status: 'draft' })
    mockAll([draft])

    renderGrid()

    await userEvent.click(screen.getByRole('button', { name: 'Entry details' }))

    expect(screen.getByLabelText('Hours')).toHaveValue('3.0')
    expect(screen.getByLabelText('Note')).toHaveValue('Some note')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it("clicking a submitted cell's detail affordance opens a read-only CellPanel", async () => {
    const submitted = makeEntry({ id: 'entry-sub', work_date: DAYS[1]!, hours: '7.5', note: 'Done', status: 'submitted' })
    mockAll([submitted])

    renderGrid()

    await userEvent.click(screen.getByRole('button', { name: 'Entry details' }))

    expect(screen.getByText('7.5 hours')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('renders a 2-decimal entry at full precision and a no-op blur does not mutate it', async () => {
    const { update } = mockAll([makeEntry({ hours: '3.25', status: 'draft' })])

    renderGrid()

    const cell = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`)
    expect((cell as HTMLInputElement).value).toBe('3.25') // not rounded to 3.3
    cell.focus()
    cell.blur()
    await waitFor(() => expect(update).not.toHaveBeenCalled())
  })

  it('clearing a rejected cell does not attempt a delete (draft-only)', async () => {
    const { del } = mockAll([makeEntry({ hours: '4.0', status: 'rejected' })])

    renderGrid()

    const cell = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`)
    await userEvent.clear(cell)
    cell.blur()
    await waitFor(() => expect(del).not.toHaveBeenCalled())
  })
})

describe('MyTimeGrid mobile day view', () => {
  function mobileSetup(entries: EntryOut[]) {
    mockBreakpoint('mobile')
    return mockAll(entries)
  }

  it('renders a pill per day with per-day totals and today selected', () => {
    const todayISO = new Date().toISOString().slice(0, 10)
    mobileSetup([makeEntry({ work_date: todayISO, hours: '4.0' })])

    renderGrid()

    for (const dayISO of DAYS) {
      expect(screen.getByRole('tab', { name: `Select ${formatHeaderDay(dayISO)}` })).toBeInTheDocument()
    }
    const todayTab = screen.getByRole('tab', { name: `Select ${formatHeaderDay(todayISO)}` })
    expect(todayTab).toHaveAttribute('aria-selected', 'true')
    expect(todayTab).toHaveTextContent('4.0')
  })

  it("selecting a day pill shows that day's project card with its hours", async () => {
    const entryWed = makeEntry({ id: 'entry-wed', work_date: DAYS[2]!, hours: '5.0', status: 'draft' })
    mobileSetup([entryWed])

    renderGrid()

    await userEvent.click(screen.getByRole('tab', { name: `Select ${formatHeaderDay(DAYS[2]!)}` }))

    expect(screen.getByText('OPS-2026 — Operations 2026')).toBeInTheDocument()
    const input = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[2]!)}`)
    expect((input as HTMLInputElement).value).toBe('5.0')
  })

  it('typing a value into a day card and blurring calls create with project_id/work_date/hours', async () => {
    const { create } = mobileSetup([makeEntry({ work_date: DAYS[1]! })])

    renderGrid()

    await userEvent.click(screen.getByRole('tab', { name: `Select ${formatHeaderDay(DAYS[2]!)}` }))
    const input = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[2]!)}`)
    await userEvent.type(input, '5')
    await userEvent.tab()

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        data: expect.objectContaining({ project_id: 'proj-1', work_date: DAYS[2], hours: 5 }),
      }),
    )
  })

  it('editing a draft day card calls update, and clearing it calls delete', async () => {
    const draft = makeEntry({ id: 'entry-draft', work_date: DAYS[1]!, hours: '3.0', status: 'draft' })
    const { update, del } = mobileSetup([draft])

    renderGrid()
    // Today-or-first default may not be Tuesday — select it explicitly.
    await userEvent.click(screen.getByRole('tab', { name: `Select ${formatHeaderDay(DAYS[1]!)}` }))

    const input = screen.getByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`)
    await userEvent.clear(input)
    await userEvent.type(input, '6')
    await userEvent.tab()
    await waitFor(() => expect(update).toHaveBeenCalledWith({ entryId: 'entry-draft', data: { hours: 6 } }))

    await userEvent.clear(input)
    await userEvent.tab()
    await waitFor(() => expect(del).toHaveBeenCalledWith({ entryId: 'entry-draft' }))
  })

  it('renders a locked (submitted) day card read-only, with its detail affordance', async () => {
    const submitted = makeEntry({ id: 'entry-sub', work_date: DAYS[1]!, hours: '7.5', status: 'submitted' })
    mobileSetup([submitted])

    renderGrid()
    await userEvent.click(screen.getByRole('tab', { name: `Select ${formatHeaderDay(DAYS[1]!)}` }))

    expect(
      screen.queryByLabelText(`Hours for OPS-2026 — Operations 2026 on ${formatHeaderDay(DAYS[1]!)}`),
    ).not.toBeInTheDocument()
    expect(screen.getAllByText('7.5').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Entry details' })).toBeInTheDocument()
  })

  it('"Submit N drafts" still submits every draft in the week from mobile view', async () => {
    const draftA = makeEntry({ id: 'entry-a', work_date: DAYS[1]!, status: 'draft' })
    const draftB = makeEntry({ id: 'entry-b', work_date: DAYS[2]!, status: 'draft' })
    const { submit } = mobileSetup([draftA, draftB])

    renderGrid()

    await userEvent.click(screen.getByRole('button', { name: 'Submit 2 drafts' }))

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
    expect(submit).toHaveBeenCalledWith({ entryId: 'entry-a' })
    expect(submit).toHaveBeenCalledWith({ entryId: 'entry-b' })
  })

  it('does not crash navigating weeks (clamps the selected day to the shown week)', async () => {
    // The mock resolves each week synchronously (like a cached week), so a stale selectedDay would
    // index a rebuilt model and crash — the render-time clamp must prevent that.
    mobileSetup([makeEntry({ work_date: DAYS[1]!, status: 'draft' })])

    renderGrid()

    await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
    await userEvent.click(screen.getByRole('button', { name: 'Previous week' }))

    // Day view still renders (no undefined-cell throw).
    expect(screen.getByRole('tablist')).toBeInTheDocument()
  })
})

describe('MyTimeGrid tablet condensed grid', () => {
  function tabletSetup(entries: EntryOut[]) {
    mockBreakpoint('tablet')
    return mockAll(entries)
  }

  it('hides empty Sat/Sun columns, revealed by "Show weekend"', async () => {
    tabletSetup([makeEntry({ work_date: DAYS[1]! })]) // Tuesday only — weekend is empty

    renderGrid()

    expect(screen.queryByRole('columnheader', { name: 'Sat' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Sun' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Show weekend' }))

    expect(screen.getByRole('columnheader', { name: 'Sat' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Sun' })).toBeInTheDocument()
  })

  it('never hides a non-empty weekend, and shows no toggle', () => {
    tabletSetup([makeEntry({ work_date: DAYS[5]!, status: 'draft' })]) // Saturday has an entry

    renderGrid()

    expect(screen.getByRole('columnheader', { name: 'Sat' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Sun' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Show weekend' })).not.toBeInTheDocument()
  })

  it('still renders the full week total footer while weekend columns are hidden', () => {
    const entries = [
      makeEntry({ id: 'a', work_date: DAYS[1]!, hours: '3.0' }),
      makeEntry({ id: 'b', work_date: DAYS[2]!, hours: '4.0' }),
    ]
    tabletSetup(entries)

    renderGrid()

    expect(screen.getByRole('columnheader', { name: 'Total' })).toBeInTheDocument()
    expect(screen.getAllByText('7.0').length).toBeGreaterThan(0) // week total unaffected by hidden columns
  })
})

/** Mirrors `formatWorkDate` in entries.ts for building expected aria-labels in these tests. */
function formatHeaderDay(workDate: string): string {
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [year, month, day] = workDate.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day!))
  return `${WEEKDAYS[date.getUTCDay()]} ${day} ${MONTHS[month! - 1]}`
}

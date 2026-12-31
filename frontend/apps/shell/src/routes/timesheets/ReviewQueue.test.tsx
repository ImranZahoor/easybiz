import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EntryOut, type TaskOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ReviewQueue } from './ReviewQueue'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useActOnEntryTask, useReviewTasks, useReviewableEntries } from './entries'

const navigateMock = vi.fn()

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./entries', async () => {
  const actual = await vi.importActual<typeof import('./entries')>('./entries')
  return {
    ...actual,
    useReviewableEntries: vi.fn(),
    useReviewTasks: vi.fn(),
    useActOnEntryTask: vi.fn(),
  }
})

const VIEWER_ID = 'viewer-1'

const ownEntry: EntryOut = {
  id: 'entry-own',
  user_id: VIEWER_ID,
  project_id: 'proj-ops',
  user: { id: VIEWER_ID, label: 'Sam Viewer' },
  project: { id: 'proj-ops', label: 'ACME-WEB — Acme website' },
  work_date: '2026-11-23',
  hours: '6.0',
  note: 'My own entry',
  status: 'submitted',
    created_at: '2026-11-24T10:00:00Z',
}

const entryA: EntryOut = {
  id: 'entry-a',
  user_id: 'user-a',
  project_id: 'proj-ops',
  user: { id: 'user-a', label: 'Bilal Ahmed' },
  project: { id: 'proj-ops', label: 'ACME-WEB — Acme website' },
  work_date: '2026-11-24',
  hours: '7.5',
  note: 'Worked on the release',
  status: 'submitted',
  created_at: '2026-11-24T10:00:00Z',
  submitted_at: '2026-11-24T19:42:00Z',
}

const entryB: EntryOut = {
  id: 'entry-b',
  user_id: 'user-b',
  project_id: 'proj-ops2',
  user: { id: 'user-b', label: 'Carol Diaz' },
  project: { id: 'proj-ops2', label: 'OPS-2027 — Ops platform' },
  work_date: '2026-11-25',
  hours: '8.0',
  note: 'Fixed the pipeline',
  status: 'submitted',
    created_at: '2026-11-24T10:00:00Z',
}

/** A workflow approval task for an entry — the review action layer looks these up by `entity_id`. */
function taskFor(entry: EntryOut): TaskOut {
  return {
    id: `task-${entry.id}`,
    request_id: `req-${entry.id}`,
    request_number: 'TS-1',
    request_type: 'timesheets.entry',
    entity_type: 'timesheets.entry',
    entity_id: entry.id,
    context: {},
    step_name: 'Manager',
    status: 'pending',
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

function mockEntries(entries: EntryOut[], overrides: Partial<ReturnType<typeof useReviewableEntries>> = {}) {
  vi.mocked(useReviewableEntries).mockReturnValue({
    data: entries,
    isLoading: false,
    refetch: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useReviewableEntries>)
}

/** Tasks default to one per entry (keyed by entity_id); a viewer never has a task for their own entry. */
function mockTasks(entries: EntryOut[]) {
  const tasks = entries.filter((entry) => entry.user_id !== VIEWER_ID).map(taskFor)
  vi.mocked(useReviewTasks).mockReturnValue({
    data: tasks,
    isLoading: false,
  } as unknown as ReturnType<typeof useReviewTasks>)
}

function mockAct(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useActOnEntryTask).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useActOnEntryTask>)
  return mutateAsync
}

/** Sets up every hook the queue reads with the given entries (and their default tasks). */
function setup(entries: EntryOut[]) {
  mockAuth()
  mockEntries(entries)
  mockTasks(entries)
  return mockAct()
}

// ReviewQueue renders a Radix Toast (for reject failures), which needs a ToastProvider ancestor.
function renderQueue() {
  return render(
    <ToastProvider>
      <ReviewQueue />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ReviewQueue', () => {
  it('renders a row per submitted entry', () => {
    setup([entryA, entryB])

    renderQueue()

    expect(screen.getByText('Worked on the release')).toBeInTheDocument()
    expect(screen.getByText('Fixed the pipeline')).toBeInTheDocument()
  })

  it('shows the employee and project labels, not the raw ids', () => {
    setup([entryA, entryB])

    renderQueue()

    expect(screen.getByText('Bilal Ahmed')).toBeInTheDocument()
    expect(screen.getByText('Carol Diaz')).toBeInTheDocument()
    expect(screen.getByText('ACME-WEB — Acme website')).toBeInTheDocument()
    expect(screen.getByText('OPS-2027 — Ops platform')).toBeInTheDocument()
    // The underlying UUIDs are never rendered.
    expect(screen.queryByText('user-a')).not.toBeInTheDocument()
    expect(screen.queryByText('proj-ops')).not.toBeInTheDocument()
  })

  it('sorts the Employee column by label (name)', async () => {
    mockAuth()
    mockEntries([entryB, entryA]) // insertion order Carol then Bilal
    mockTasks([entryB, entryA])
    mockAct()

    renderQueue()

    // `compareDocumentPosition` returns FOLLOWING when the first node precedes the second.
    const precedes = (first: HTMLElement, second: HTMLElement) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

    const employeeHeader = screen.getByRole('button', { name: 'Employee' })
    await userEvent.click(employeeHeader) // asc by name: Bilal before Carol
    expect(precedes(screen.getByText('Bilal Ahmed'), screen.getByText('Carol Diaz'))).toBe(true)

    await userEvent.click(employeeHeader) // desc: Carol before Bilal
    expect(precedes(screen.getByText('Carol Diaz'), screen.getByText('Bilal Ahmed'))).toBe(true)
  })

  it('narrows rows via the filter input (globalFilter over employee/project/note)', async () => {
    setup([entryA, entryB])

    renderQueue()

    // Matches entryB's note; entryA drops out.
    await userEvent.type(screen.getByPlaceholderText('Filter by employee, project, note'), 'pipeline')
    expect(screen.getByText('Fixed the pipeline')).toBeInTheDocument()
    expect(screen.queryByText('Worked on the release')).not.toBeInTheDocument()

    // Also matches on the employee (label) column.
    await userEvent.clear(screen.getByPlaceholderText('Filter by employee, project, note'))
    await userEvent.type(screen.getByPlaceholderText('Filter by employee, project, note'), 'Bilal')
    expect(screen.getByText('Worked on the release')).toBeInTheDocument()
    expect(screen.queryByText('Fixed the pipeline')).not.toBeInTheDocument()
  })

  it('narrows rows via the Project column filter', async () => {
    setup([entryA, entryB])

    renderQueue()

    await userEvent.click(screen.getByRole('button', { name: 'Filter Project' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter Project' }), 'OPS-2027{Enter}')

    expect(screen.getByText('Fixed the pipeline')).toBeInTheDocument()
    expect(screen.queryByText('Worked on the release')).not.toBeInTheDocument()
  })

  it('disables Approve on the viewer own row', () => {
    setup([ownEntry, entryA])

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr')
    expect(ownRow).not.toBeNull()
    const ownApprove = within(ownRow as HTMLElement).getByRole('button', { name: 'Approve' })
    expect(ownApprove).toBeDisabled()

    const otherRow = screen.getByText('Worked on the release').closest('tr')
    const otherApprove = within(otherRow as HTMLElement).getByRole('button', { name: 'Approve' })
    expect(otherApprove).toBeEnabled()
  })

  it('also disables Reject on the viewer own row (reviewing own time is blocked both ways)', () => {
    setup([ownEntry, entryA])

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr') as HTMLElement
    expect(within(ownRow).getByRole('button', { name: 'Reject' })).toBeDisabled()
    const otherRow = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    expect(within(otherRow).getByRole('button', { name: 'Reject' })).toBeEnabled()
  })

  it('makes the viewer own row non-selectable (its checkbox is disabled)', () => {
    setup([ownEntry, entryA])

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr') as HTMLElement
    expect(within(ownRow).getByRole('checkbox', { name: 'Select row' })).toBeDisabled()
    const otherRow = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    expect(within(otherRow).getByRole('checkbox', { name: 'Select row' })).toBeEnabled()
  })

  it('acts on both tasks and clears the selection on "Approve selected"', async () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockTasks([entryA, entryB])
    const actMutateAsync = mockAct()

    renderQueue()

    const rowA = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    const rowB = screen.getByText('Fixed the pipeline').closest('tr') as HTMLElement
    await userEvent.click(within(rowA).getByRole('checkbox', { name: /select row/i }))
    await userEvent.click(within(rowB).getByRole('checkbox', { name: /select row/i }))

    const approveSelected = screen.getByRole('button', { name: 'Approve selected' })
    await userEvent.click(approveSelected)

    await waitFor(() => expect(actMutateAsync).toHaveBeenCalledTimes(2))
    expect(actMutateAsync).toHaveBeenCalledWith({ taskId: 'task-entry-a', data: { decision: 'approve' } })
    expect(actMutateAsync).toHaveBeenCalledWith({ taskId: 'task-entry-b', data: { decision: 'approve' } })

    await waitFor(() =>
      expect(within(rowA).getByRole('checkbox', { name: /select row/i })).not.toBeChecked(),
    )
    expect(within(rowB).getByRole('checkbox', { name: /select row/i })).not.toBeChecked()
  })

  it('renders exactly one selection toolbar (DataGrid own) with count + hours + Clear + Approve selected', async () => {
    setup([entryA, entryB])

    renderQueue()

    const rowA = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(rowA).getByRole('checkbox', { name: /select row/i }))

    // DataGrid renders the ONE toolbar: a single "N selected" count + the bulkActions node.
    // (getByText throws on >1 match, so this also asserts there is exactly one toolbar.)
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(screen.getByText('· 7.5 h')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve selected' })).toBeInTheDocument()

    // Clear empties the selection and dismisses the toolbar.
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByText('1 selected')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve selected' })).not.toBeInTheDocument()
  })

  it('keeps the same entry selected (id-keyed) after re-sorting the grid', async () => {
    setup([entryA, entryB])

    renderQueue()

    const rowA = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(rowA).getByRole('checkbox', { name: /select row/i }))

    // Re-sort by Hours (asc then desc) so entry-a moves below entry-b.
    const hoursHeader = screen.getByRole('button', { name: /hours/i })
    await userEvent.click(hoursHeader)
    await userEvent.click(hoursHeader)

    // The same entry stays checked after the reorder.
    const rowAfter = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    expect(within(rowAfter).getByRole('checkbox', { name: /select row/i })).toBeChecked()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })

  it('approves a row by acting on its workflow task', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    const actMutateAsync = mockAct()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    await waitFor(() =>
      expect(actMutateAsync).toHaveBeenCalledWith({ taskId: 'task-entry-a', data: { decision: 'approve' } }),
    )
  })

  it('rejects a row by acting on its task with an empty comment', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    const actMutateAsync = mockAct()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Reject' }))

    await waitFor(() =>
      expect(actMutateAsync).toHaveBeenCalledWith({ taskId: 'task-entry-a', data: { decision: 'reject', comment: '' } }),
    )
  })

  it('keeps the own-entry reason muted', () => {
    setup([ownEntry, entryA])

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr') as HTMLElement
    expect(within(ownRow).getByText('Your own entry')).toHaveClass('text-muted')
  })

  it('shows a failure toast (and does not disable the row) when approve fails with a non-401 ApiError', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    mockAct(vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })))

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(screen.getByText("Couldn't approve entry")).toBeInTheDocument())
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('navigates to /login when approve fails with a 401', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    mockAct(vi.fn().mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' })))

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
  })

  it('opens the entry panel for its note when a row is clicked', async () => {
    setup([entryA, entryB])

    renderQueue()

    // Click anywhere on the row (its note cell) — not the checkbox or action buttons.
    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByText('Worked on the release'))

    await waitFor(() => expect(screen.getAllByText('Worked on the release').length).toBeGreaterThan(1))
  })

  it('opens the entry panel when a row is activated via the keyboard', async () => {
    setup([entryA, entryB])

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    row.focus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(screen.getAllByText('Worked on the release').length).toBeGreaterThan(1))
  })

  it('does NOT open the panel when the row checkbox is clicked', async () => {
    setup([entryA])

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('checkbox', { name: /select row/i }))

    // Still exactly one occurrence (the table cell) — no panel copy appeared.
    expect(screen.getAllByText('Worked on the release')).toHaveLength(1)
    // ...but the selection toolbar did appear.
    expect(screen.getByRole('button', { name: 'Approve selected' })).toBeInTheDocument()
  })

  it('renders the work-date range in the header meta', () => {
    setup([entryA, entryB])

    renderQueue()

    expect(
      screen.getByText(
        (content) => content.includes('Tue 24 Nov') && content.includes('Wed 25 Nov'),
      ),
    ).toBeInTheDocument()
  })

  it('does not fire a second approve while the first is still pending (in-flight guard)', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    // A deferred act that never settles during the test — keeps the row in flight.
    const actMutateAsync = vi.fn().mockReturnValue(new Promise<void>(() => {}))
    mockAct(actMutateAsync)

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    // Once loading, the button's accessible name picks up the spinner label ("Loading Approve"),
    // so re-query by a substring regex. DataGrid rebuilds cells on the state change, so always
    // re-query the current node rather than holding a (possibly detached) reference.
    const freshRow = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await waitFor(() =>
      expect(within(freshRow).getByRole('button', { name: /approve/i })).toBeDisabled(),
    )
    // A second click on the disabled/in-flight button must be a no-op.
    await userEvent.click(within(freshRow).getByRole('button', { name: /approve/i }))

    expect(actMutateAsync).toHaveBeenCalledTimes(1)
  })

  it('surfaces a toast when a reject fails', async () => {
    mockAuth()
    mockEntries([entryA])
    mockTasks([entryA])
    mockAct(vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })))

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Reject' }))

    await waitFor(() => expect(screen.getByText("Couldn't reject entry")).toBeInTheDocument())
  })

  it('hides the Reject action in the detail panel for your own entry', async () => {
    setup([ownEntry])

    renderQueue()

    await userEvent.click(screen.getByText('My own entry')) // row click opens the panel
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Another approver must approve it.')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  })

  it("shows the Reject action in the detail panel for another user's entry", async () => {
    setup([entryA])

    renderQueue()

    await userEvent.click(screen.getByText('Worked on the release'))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('shows the entry HISTORY (submitted + draft-created) in the detail panel', async () => {
    setup([entryA])

    renderQueue()

    await userEvent.click(screen.getByText('Worked on the release'))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'History' })).toBeInTheDocument()
    expect(within(panel).getByText('Submitted by Bilal Ahmed')).toBeInTheDocument()
    expect(within(panel).getByText('Draft created')).toBeInTheDocument()
    // The submitted time also appears as a detail row (24 Nov 19:42).
    expect(within(panel).getAllByText('24 Nov 19:42').length).toBeGreaterThan(0)
  })
})

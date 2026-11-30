import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { ReviewQueue } from './ReviewQueue'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useApproveEntry, useRejectEntry, useReviewableEntries } from './entries'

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
    useApproveEntry: vi.fn(),
    useRejectEntry: vi.fn(),
  }
})

const VIEWER_ID = 'viewer-1'

const ownEntry: EntryOut = {
  id: 'entry-own',
  user_id: VIEWER_ID,
  project_id: 'OPS-2026',
  work_date: '2026-11-23',
  hours: '6.0',
  note: 'My own entry',
  status: 'submitted',
}

const entryA: EntryOut = {
  id: 'entry-a',
  user_id: 'user-a',
  project_id: 'OPS-2026',
  work_date: '2026-11-24',
  hours: '7.5',
  note: 'Worked on the release',
  status: 'submitted',
}

const entryB: EntryOut = {
  id: 'entry-b',
  user_id: 'user-b',
  project_id: 'OPS-2027',
  work_date: '2026-11-25',
  hours: '8.0',
  note: 'Fixed the pipeline',
  status: 'submitted',
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: VIEWER_ID, email: 'sam@acme.test', permissions: [], menu: [] },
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

function mockApprove(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useApproveEntry).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useApproveEntry>)
  return mutateAsync
}

function mockReject(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRejectEntry).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useRejectEntry>)
  return mutateAsync
}

// ReviewQueue renders a Radix Toast (for reject failures), which needs a ToastProvider ancestor.
function renderQueue() {
  return render(
    <ToastProvider>
      <ReviewQueue />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ReviewQueue', () => {
  it('renders a row per submitted entry', () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockApprove()
    mockReject()

    renderQueue()

    expect(screen.getByText('Worked on the release')).toBeInTheDocument()
    expect(screen.getByText('Fixed the pipeline')).toBeInTheDocument()
  })

  it('disables Approve on the viewer own row', () => {
    mockAuth()
    mockEntries([ownEntry, entryA])
    mockApprove()
    mockReject()

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr')
    expect(ownRow).not.toBeNull()
    const ownApprove = within(ownRow as HTMLElement).getByRole('button', { name: 'Approve' })
    expect(ownApprove).toBeDisabled()

    const otherRow = screen.getByText('Worked on the release').closest('tr')
    const otherApprove = within(otherRow as HTMLElement).getByRole('button', { name: 'Approve' })
    expect(otherApprove).toBeEnabled()
  })

  it('calls approve twice and clears the selection on "Approve selected"', async () => {
    mockAuth()
    mockEntries([entryA, entryB])
    const approveMutateAsync = mockApprove()
    mockReject()

    renderQueue()

    const rowA = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    const rowB = screen.getByText('Fixed the pipeline').closest('tr') as HTMLElement
    await userEvent.click(within(rowA).getByRole('checkbox', { name: /select row/i }))
    await userEvent.click(within(rowB).getByRole('checkbox', { name: /select row/i }))

    const approveSelected = screen.getByRole('button', { name: 'Approve selected' })
    await userEvent.click(approveSelected)

    await waitFor(() => expect(approveMutateAsync).toHaveBeenCalledTimes(2))
    expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-a' })
    expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-b' })

    await waitFor(() =>
      expect(within(rowA).getByRole('checkbox', { name: /select row/i })).not.toBeChecked(),
    )
    expect(within(rowB).getByRole('checkbox', { name: /select row/i })).not.toBeChecked()
  })

  it('marks a row "Over your approval limit" and disables it when approve rejects with an ApiError', async () => {
    mockAuth()
    mockEntries([entryA])
    const approveMutateAsync = mockApprove(
      vi.fn().mockRejectedValue(new ApiError({ status: 403, code: 'policy.denied', detail: 'Over limit' })),
    )
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    const approveButton = within(row).getByRole('button', { name: 'Approve' })
    await userEvent.click(approveButton)

    await waitFor(() => expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-a' }))
    await waitFor(() => expect(within(row).getByText('Over your approval limit')).toBeInTheDocument())
    expect(within(row).getByText('Over your approval limit')).toHaveClass('text-warn')
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('warn-styles the over-limit reason but keeps the own-entry reason muted', () => {
    mockAuth()
    mockEntries([ownEntry, entryA])
    mockApprove()
    mockReject()

    renderQueue()

    const ownRow = screen.getByText('My own entry').closest('tr') as HTMLElement
    expect(within(ownRow).getByText('Your own entry')).toHaveClass('text-muted')
    expect(within(ownRow).getByText('Your own entry')).not.toHaveClass('text-warn')
  })

  it('shows a failure toast (and does not disable the row) when approve rejects with a non-403 ApiError', async () => {
    mockAuth()
    mockEntries([entryA])
    const approveMutateAsync = mockApprove(
      vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })),
    )
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-a' }))
    await waitFor(() => expect(screen.getByText("Couldn't approve entry")).toBeInTheDocument())
    expect(within(row).queryByText('Over your approval limit')).not.toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('navigates to /login when approve rejects with a 401', async () => {
    mockAuth()
    mockEntries([entryA])
    const approveMutateAsync = mockApprove(
      vi.fn().mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' })),
    )
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-a' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
  })

  it('opens the entry panel for its note when a row is clicked', async () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockApprove()
    mockReject()

    renderQueue()

    // Click anywhere on the row (its note cell) — not the checkbox or action buttons.
    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByText('Worked on the release'))

    await waitFor(() => expect(screen.getAllByText('Worked on the release').length).toBeGreaterThan(1))
  })

  it('opens the entry panel when a row is activated via the keyboard', async () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockApprove()
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    row.focus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() => expect(screen.getAllByText('Worked on the release').length).toBeGreaterThan(1))
  })

  it('does NOT open the panel when the row checkbox is clicked', async () => {
    mockAuth()
    mockEntries([entryA])
    mockApprove()
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('checkbox', { name: /select row/i }))

    // Still exactly one occurrence (the table cell) — no panel copy appeared.
    expect(screen.getAllByText('Worked on the release')).toHaveLength(1)
    // ...but the selection toolbar did appear.
    expect(screen.getByRole('button', { name: 'Approve selected' })).toBeInTheDocument()
  })

  it('renders the work-date range in the header meta', () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockApprove()
    mockReject()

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
    // A deferred approve that never settles during the test — keeps the row in flight.
    const approveMutateAsync = vi.fn().mockReturnValue(new Promise<void>(() => {}))
    mockApprove(approveMutateAsync)
    mockReject()

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    // Hold the button reference — React reuses the same DOM node across re-render, and once
    // loading the button's accessible name picks up the spinner label so a by-name re-query
    // would miss it.
    const approveButton = within(row).getByRole('button', { name: 'Approve' })
    await userEvent.click(approveButton)
    // Button is now in its loading/disabled state; a second click must be a no-op.
    await waitFor(() => expect(approveButton).toBeDisabled())
    await userEvent.click(approveButton)

    expect(approveMutateAsync).toHaveBeenCalledTimes(1)
  })

  it('surfaces a toast when a reject fails', async () => {
    mockAuth()
    mockEntries([entryA])
    mockApprove()
    mockReject(
      vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })),
    )

    renderQueue()

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Reject' }))

    await waitFor(() => expect(screen.getByText("Couldn't reject entry")).toBeInTheDocument())
  })
})

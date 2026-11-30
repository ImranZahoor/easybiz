import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { ReviewQueue } from './ReviewQueue'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useApproveEntry, useRejectEntry, useReviewableEntries } from './entries'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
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

    render(<ReviewQueue />)

    expect(screen.getByText('Worked on the release')).toBeInTheDocument()
    expect(screen.getByText('Fixed the pipeline')).toBeInTheDocument()
  })

  it('disables Approve on the viewer own row', () => {
    mockAuth()
    mockEntries([ownEntry, entryA])
    mockApprove()
    mockReject()

    render(<ReviewQueue />)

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

    render(<ReviewQueue />)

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

    render(<ReviewQueue />)

    const row = screen.getByText('Worked on the release').closest('tr') as HTMLElement
    const approveButton = within(row).getByRole('button', { name: 'Approve' })
    await userEvent.click(approveButton)

    await waitFor(() => expect(approveMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-a' }))
    await waitFor(() => expect(within(row).getByText('Over your approval limit')).toBeInTheDocument())
    expect(within(row).getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('shows the selected row note in the entry panel', async () => {
    mockAuth()
    mockEntries([entryA, entryB])
    mockApprove()
    mockReject()

    render(<ReviewQueue />)

    await userEvent.click(screen.getByRole('button', { name: 'Worked on the release' }))

    await waitFor(() => expect(screen.getAllByText('Worked on the release').length).toBeGreaterThan(1))
  })
})

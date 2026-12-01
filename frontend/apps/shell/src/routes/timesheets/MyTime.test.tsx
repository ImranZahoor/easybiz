import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { EntryOut, ProjectOut } from '@easybiz/api-client'
import { MyTime } from './MyTime'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreateEntry, useMyEntries, useProjects, useSubmitEntry } from './entries'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./entries', async () => {
  const actual = await vi.importActual<typeof import('./entries')>('./entries')
  return {
    ...actual,
    useMyEntries: vi.fn(),
    useCreateEntry: vi.fn(),
    useSubmitEntry: vi.fn(),
    useProjects: vi.fn(),
  }
})

const VIEWER_ID = 'viewer-1'

const project: ProjectOut = { id: 'proj-1', code: 'OPS-2026', name: 'Operations 2026', is_active: true }

const draftEntry: EntryOut = {
  id: 'entry-draft',
  user_id: VIEWER_ID,
  project_id: 'proj-1',
  work_date: '2026-11-23',
  hours: '3.0',
  note: 'Draft note',
  status: 'draft',
}

const submittedEntry: EntryOut = {
  id: 'entry-sub',
  user_id: VIEWER_ID,
  project_id: 'proj-1',
  work_date: '2026-11-24',
  hours: '7.5',
  note: 'Submitted note',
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

function mockEntries(entries: EntryOut[], overrides: Partial<ReturnType<typeof useMyEntries>> = {}) {
  vi.mocked(useMyEntries).mockReturnValue({
    data: entries,
    isLoading: false,
    refetch: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useMyEntries>)
}

function mockProjects(projects: ProjectOut[]) {
  vi.mocked(useProjects).mockReturnValue({
    data: projects,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useProjects>)
}

function mockCreateEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useCreateEntry).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateEntry>)
  return mutateAsync
}

function mockSubmitEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useSubmitEntry).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useSubmitEntry>)
  return mutateAsync
}

// jsdom has no layout, so DataGrid's virtualizer measures everything as 0 height. Stub the
// getters it reads so the virtualizer converges and renders rows (see DataGrid.test.tsx).
let heightSpies: ReturnType<typeof vi.spyOn>[]

beforeEach(() => {
  heightSpies = [
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400),
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800),
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32),
  ]
})

afterEach(() => {
  for (const spy of heightSpies) spy.mockRestore()
  cleanup()
  vi.clearAllMocks()
})

describe('MyTime', () => {
  it('renders a row per own entry', () => {
    mockAuth()
    mockEntries([draftEntry, submittedEntry])
    mockProjects([project])
    mockCreateEntry()
    mockSubmitEntry()

    render(<MyTime />)

    expect(screen.getByText('Draft note')).toBeInTheDocument()
    expect(screen.getByText('Submitted note')).toBeInTheDocument()
  })

  it('opens the Log time dialog', async () => {
    mockAuth()
    mockEntries([])
    mockProjects([project])
    mockCreateEntry()
    mockSubmitEntry()

    render(<MyTime />)

    await userEvent.click(screen.getByRole('button', { name: /^Log time/ }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('submits a valid Log time form and calls CreateEntry', async () => {
    mockAuth()
    mockEntries([])
    mockProjects([project])
    const createMutateAsync = mockCreateEntry()
    mockSubmitEntry()

    render(<MyTime />)

    await userEvent.click(screen.getByRole('button', { name: /^Log time/ }))

    await userEvent.click(screen.getByRole('combobox', { name: 'Project' }))
    await userEvent.click(await screen.findByRole('option', { name: /OPS-2026/ }))

    const hoursInput = screen.getByLabelText('Hours')
    await userEvent.clear(hoursInput)
    await userEvent.type(hoursInput, '7.5')

    // The background "Log time" opener is aria-hidden while the modal dialog
    // is open, so this unambiguously targets the dialog's primary action.
    await userEvent.click(screen.getByRole('button', { name: /^Log time/ }))

    await waitFor(() =>
      expect(createMutateAsync).toHaveBeenCalledWith({
        data: expect.objectContaining({ project_id: 'proj-1', hours: '7.5' }),
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it("calls SubmitEntry for a draft's Submit action", async () => {
    mockAuth()
    mockEntries([draftEntry])
    mockProjects([project])
    mockCreateEntry()
    const submitMutateAsync = mockSubmitEntry()

    render(<MyTime />)

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => expect(submitMutateAsync).toHaveBeenCalledWith({ entryId: 'entry-draft' }))
  })

  it('does not show a Submit action for a non-draft entry', () => {
    mockAuth()
    mockEntries([submittedEntry])
    mockProjects([project])
    mockCreateEntry()
    mockSubmitEntry()

    render(<MyTime />)

    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })
})

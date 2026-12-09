import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { EntryOut } from '@easybiz/api-client'
import { ApiError } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { CellPanel, type CellPanelProps } from './CellPanel'
import { useSubmitEntry, useUpdateEntry } from './entries'

vi.mock('./entries', async () => {
  const actual = await vi.importActual<typeof import('./entries')>('./entries')
  return { ...actual, useUpdateEntry: vi.fn(), useSubmitEntry: vi.fn() }
})

const project = { id: 'proj-1', label: 'OPS-2026 — Operations 2026' }
const DAY_ISO = '2026-11-24' // Tue

function makeEntry(overrides: Partial<EntryOut> = {}): EntryOut {
  return {
    id: 'entry-1',
    user_id: 'viewer-1',
    project_id: 'proj-1',
    user: { id: 'viewer-1', label: 'Sam Viewer' },
    project: { id: 'proj-1', label: 'OPS-2026 — Operations 2026' },
    work_date: DAY_ISO,
    hours: '3.0',
    note: 'Existing note',
    status: 'draft',
    created_at: '2026-11-23T09:00:00Z',
    ...overrides,
  }
}

function mockUpdateEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useUpdateEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useUpdateEntry>)
  return mutateAsync
}

function mockSubmitEntry(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useSubmitEntry).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useSubmitEntry>)
  return mutateAsync
}

function renderPanel(props: Partial<CellPanelProps> = {}) {
  const onOpenChange = vi.fn()
  const onSaved = vi.fn()
  render(
    <ToastProvider>
      <CellPanel
        open
        onOpenChange={onOpenChange}
        project={project}
        dayISO={DAY_ISO}
        entry={makeEntry()}
        onSaved={onSaved}
        {...props}
      />
    </ToastProvider>,
  )
  return { onOpenChange, onSaved }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('CellPanel', () => {
  it("shows a draft cell's hours and note", () => {
    mockUpdateEntry()
    mockSubmitEntry()

    renderPanel({ entry: makeEntry({ hours: '3.0', note: 'Existing note' }) })

    expect(screen.getByLabelText('Hours')).toHaveValue('3.0')
    expect(screen.getByLabelText('Note')).toHaveValue('Existing note')
    expect(screen.getByText('Draft')).toBeInTheDocument()
  })

  it('editing the note and clicking Save calls update with entryId + hours + note, then onSaved', async () => {
    const update = mockUpdateEntry()
    mockSubmitEntry()

    const { onSaved, onOpenChange } = renderPanel({ entry: makeEntry({ id: 'entry-draft', hours: '3.0', note: 'Old' }) })

    const noteField = screen.getByLabelText('Note')
    await userEvent.clear(noteField)
    await userEvent.type(noteField, 'New note')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ entryId: 'entry-draft', data: { hours: 3, note: 'New note' } }),
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('clicking Submit calls submit with the entryId', async () => {
    mockUpdateEntry()
    const submit = mockSubmitEntry()

    const { onSaved } = renderPanel({ entry: makeEntry({ id: 'entry-draft' }) })

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => expect(submit).toHaveBeenCalledWith({ entryId: 'entry-draft' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('a rejected ApiError on Save shows the message and does not close the panel', async () => {
    const update = mockUpdateEntry(
      vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'wrong_status', detail: 'Entry is no longer a draft' })),
    )
    mockSubmitEntry()

    const { onOpenChange } = renderPanel({ entry: makeEntry({ id: 'entry-draft' }) })

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(await screen.findByText('Entry is no longer a draft')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it("a submitted entry's panel is read-only — no Save/Submit button", () => {
    mockUpdateEntry()
    mockSubmitEntry()

    renderPanel({ entry: makeEntry({ status: 'submitted', hours: '5.0', note: 'Did the thing' }) })

    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
    expect(screen.getByText('Submitted')).toBeInTheDocument()
    expect(screen.getByText('5.0 hours')).toBeInTheDocument()
    expect(screen.getByText('Did the thing')).toBeInTheDocument()
  })

  it('a multiple-entry cell lists its entries read-only', () => {
    mockUpdateEntry()
    mockSubmitEntry()

    const entries = [
      makeEntry({ id: 'entry-a', hours: '2.0', status: 'approved' }),
      makeEntry({ id: 'entry-b', hours: '1.5', status: 'draft' }),
    ]
    renderPanel({ entry: null, entries })

    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.getByText('2.0 h')).toBeInTheDocument()
    expect(screen.getByText('1.5 h')).toBeInTheDocument()
  })
})

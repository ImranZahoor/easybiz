import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AuditOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { AuditLog } from './AuditLog'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useActorEmails, useAuditLog } from './auditAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./auditAdmin', async () => {
  const actual = await vi.importActual<typeof import('./auditAdmin')>('./auditAdmin')
  return { ...actual, useAuditLog: vi.fn(), useActorEmails: vi.fn() }
})

function makeRow(overrides: Partial<AuditOut> = {}): AuditOut {
  return {
    at: '2026-11-29T16:51:00Z',
    actor_id: 'user-1',
    action: 'user.added',
    entity: 'user',
    entity_id: 'user-2abcdef0',
    ...overrides,
  }
}

function mockAudit(rows: AuditOut[]) {
  vi.mocked(useAuditLog).mockReturnValue({ data: rows, isLoading: false } as unknown as ReturnType<typeof useAuditLog>)
}

function mockActors(map: Map<string, string>) {
  vi.mocked(useActorEmails).mockReturnValue(map)
}

function mockAuth(hasPermission: (code: string) => boolean = () => true) {
  vi.mocked(useAuth).mockReturnValue({ hasPermission } as unknown as AuthContextValue)
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  mockAuth()
  mockActors(new Map())
})

describe('AuditLog', () => {
  it('lists events with time, action, and target', () => {
    mockAudit([makeRow()])
    renderWithActors(new Map())

    expect(screen.getByText('29 Nov 16:51')).toBeInTheDocument()
    expect(screen.getByText('user.added')).toBeInTheDocument()
    expect(screen.getByText('user user-2ab')).toBeInTheDocument()
  })

  it('resolves the actor to an email when known, else the raw id, and — when null', () => {
    mockAudit([
      makeRow({ actor_id: 'user-1' }),
      makeRow({ actor_id: 'user-x', entity_id: 'e2' }),
      makeRow({ actor_id: null, entity_id: 'e3' }),
    ])
    renderWithActors(new Map([['user-1', 'ann@acme.com']]))

    expect(screen.getByText('ann@acme.com')).toBeInTheDocument() // resolved
    expect(screen.getByText('user-x')).toBeInTheDocument() // unresolved → raw id
    expect(screen.getByText('—')).toBeInTheDocument() // null actor
  })

  it('narrows rows by the search box', async () => {
    mockAudit([makeRow({ action: 'user.added' }), makeRow({ action: 'role.deleted', entity_id: 'e2' })])
    renderWithActors(new Map())

    await userEvent.type(screen.getByPlaceholderText('Filter by actor, action, target'), 'role.deleted')
    expect(screen.getByText('role.deleted')).toBeInTheDocument()
    expect(screen.queryByText('user.added')).not.toBeInTheDocument()
  })

  it('opens the detail panel and copies the row as JSON', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    mockAudit([makeRow()])
    renderWithActors(new Map([['user-1', 'ann@acme.com']]))

    await userEvent.click(screen.getByText('user.added'))
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByText('Audit event')).toBeInTheDocument()

    await userEvent.click(within(panel).getByRole('button', { name: 'Copy as JSON' }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(JSON.parse(writeText.mock.calls[0]![0])).toMatchObject({ action: 'user.added', entity: 'user' })
  })

  it('disables the actor lookup and shows raw ids without core.user.read', () => {
    mockAuth((code) => code !== 'core.user.read')
    mockAudit([makeRow({ actor_id: 'user-1' })])
    renderWithActors(new Map())

    // The users query is gated off, and the actor falls back to the raw id.
    expect(useActorEmails).toHaveBeenCalledWith(false)
    expect(screen.getByText('user-1')).toBeInTheDocument()
  })

  it('shows an empty state when there are no events', () => {
    mockAudit([])
    renderWithActors(new Map())
    expect(screen.getByText('No audit events')).toBeInTheDocument()
  })
})

function renderWithActors(map: Map<string, string>) {
  mockActors(map)
  return render(<AuditLog />)
}

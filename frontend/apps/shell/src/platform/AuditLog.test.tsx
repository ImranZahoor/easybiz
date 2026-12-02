import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PlatformAuditOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { AuditLog } from './AuditLog'
import { useAuditLog } from './audit'

setupVirtualizerStub()

vi.mock('./audit', async () => {
  const actual = await vi.importActual<typeof import('./audit')>('./audit')
  return { ...actual, useAuditLog: vi.fn() }
})

const suspend: PlatformAuditOut = {
  at: '2026-11-29T16:51:00Z',
  actor_email: 'sam@acme.test',
  action: 'tenant.suspend',
  target: 'acme',
  detail: { reason: 'non-payment' },
}

const enableModule: PlatformAuditOut = {
  at: '2026-11-28T09:05:00Z',
  actor_email: 'jo@acme.test',
  action: 'module.enable',
  target: 'globex',
  detail: {},
}

const nestedDetail: PlatformAuditOut = {
  at: '2026-11-27T12:00:00Z',
  actor_email: 'sam@acme.test',
  action: 'tenant.create',
  target: 'initech',
  detail: { changes: { before: null, after: 'active' }, tags: ['new', 'trial'] },
}

function mockAuditLog(data: PlatformAuditOut[], isLoading = false) {
  vi.mocked(useAuditLog).mockReturnValue({
    data,
    isLoading,
  } as unknown as ReturnType<typeof useAuditLog>)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AuditLog', () => {
  it('renders the PageHeader', () => {
    mockAuditLog([suspend])

    render(<AuditLog />)

    expect(screen.getByRole('heading', { name: 'Platform audit log' })).toBeInTheDocument()
  })

  it('renders a row per audit entry with formatted time, operator, mono action, target, and detail', () => {
    mockAuditLog([suspend])

    render(<AuditLog />)

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('29 Nov 16:51')).toBeInTheDocument()
    expect(within(row).getByText('sam@acme.test')).toBeInTheDocument()
    expect(within(row).getByText('tenant.suspend')).toBeInTheDocument()
    expect(within(row).getByText('acme')).toBeInTheDocument()
    expect(within(row).getByText('reason: non-payment')).toBeInTheDocument()
  })

  it('typing in the search narrows rows by operator, action, or target', async () => {
    mockAuditLog([suspend, enableModule])

    render(<AuditLog />)

    await userEvent.type(
      screen.getByPlaceholderText('Filter by operator, action, target'),
      'globex',
    )

    expect(screen.getByText('module.enable')).toBeInTheDocument()
    expect(screen.queryByText('tenant.suspend')).not.toBeInTheDocument()
  })

  it('shows an EmptyState when there are no audit events', () => {
    mockAuditLog([])

    render(<AuditLog />)

    expect(screen.getByText('No audit events')).toBeInTheDocument()
  })

  it('renders a row with an empty detail object without crashing', () => {
    mockAuditLog([enableModule])

    render(<AuditLog />)

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('—')).toBeInTheDocument()
  })

  it('renders a row with a nested-object detail without crashing', () => {
    mockAuditLog([nestedDetail])

    render(<AuditLog />)

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('tenant.create')).toBeInTheDocument()
    expect(within(row).getByText(/changes: \{"before":null,"after":"active"\}/)).toBeInTheDocument()
  })
})

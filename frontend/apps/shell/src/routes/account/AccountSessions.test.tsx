import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type SessionOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { AccountSessions } from './AccountSessions'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useDeleteSession, useLogoutAll, useSessions } from '../admin/authSessions'

const navigateMock = vi.fn()

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('../admin/authSessions', async () => {
  const actual = await vi.importActual<typeof import('../admin/authSessions')>('../admin/authSessions')
  return {
    ...actual,
    useSessions: vi.fn(),
    useDeleteSession: vi.fn(),
    useLogoutAll: vi.fn(),
  }
})

const currentSession: SessionOut = {
  family: 'family-current',
  user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120',
  ip: '203.0.113.5',
  created_at: '2026-11-23T09:15:00Z',
  current: true,
}

const otherSession: SessionOut = {
  family: 'family-other',
  user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604',
  ip: '198.51.100.9',
  created_at: '2026-11-20T18:30:00Z',
  current: false,
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockSessions(sessions: SessionOut[]) {
  vi.mocked(useSessions).mockReturnValue({
    data: sessions,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useSessions>)
}

function mockDeleteSession(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDeleteSession).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useDeleteSession>)
  return mutateAsync
}

function mockLogoutAll(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useLogoutAll).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useLogoutAll>)
  return mutateAsync
}

// AccountSessions renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderAccountSessions() {
  return render(
    <ToastProvider>
      <AccountSessions />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AccountSessions', () => {
  it('renders a row per session with the current one marked', () => {
    mockAuth()
    mockSessions([currentSession, otherSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    expect(screen.getByText(currentSession.user_agent)).toBeInTheDocument()
    expect(screen.getByText(otherSession.user_agent)).toBeInTheDocument()
    expect(screen.getByText('This device')).toBeInTheDocument()
  })

  it('exposes sortable Device/Started headers and reorders rows by Started on click', async () => {
    mockAuth()
    // Insertion order is current (created 2026-11-23) then other (created 2026-11-20).
    mockSessions([currentSession, otherSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    expect(screen.getByRole('button', { name: 'Device' })).toBeInTheDocument()
    const startedHeader = screen.getByRole('button', { name: /Started/ })

    // Ascending by Started → the older session (other, 2026-11-20) surfaces first.
    await userEvent.click(startedHeader)
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByText(otherSession.user_agent)).toBeInTheDocument()
    expect(within(rows[1]!).getByText(currentSession.user_agent)).toBeInTheDocument()
  })

  it('narrows rows via the filter input (device or IP)', async () => {
    mockAuth()
    mockSessions([currentSession, otherSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    await userEvent.type(screen.getByPlaceholderText('Filter by device or IP'), '198.51.100.9')

    expect(screen.getByText(otherSession.user_agent)).toBeInTheDocument()
    expect(screen.queryByText(currentSession.user_agent)).not.toBeInTheDocument()
  })

  it('narrows rows via the Device column filter', async () => {
    mockAuth()
    mockSessions([currentSession, otherSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    await userEvent.click(screen.getByRole('button', { name: 'Filter Device' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter Device' }), 'iPhone{Enter}')

    expect(screen.getByText(otherSession.user_agent)).toBeInTheDocument()
    expect(screen.queryByText(currentSession.user_agent)).not.toBeInTheDocument()
  })

  it('renders the ip and the formatted "Started" date for a session', () => {
    mockAuth()
    mockSessions([otherSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    expect(screen.getByText('198.51.100.9')).toBeInTheDocument()
    // created_at '2026-11-20T18:30:00Z' -> local date, formatted "<Wkd> <D> <Mon>".
    const started = new Date(otherSession.created_at)
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const expected = `${weekdays[started.getDay()]} ${started.getDate()} ${months[started.getMonth()]}`
    expect(screen.getByText(expected)).toBeInTheDocument()
  })

  it('renders user_agent as plain escaped text, not markup', () => {
    mockAuth()
    const maliciousSession: SessionOut = {
      ...otherSession,
      family: 'family-evil',
      user_agent: '<img src=x onerror=alert(1)>',
    }
    mockSessions([maliciousSession])
    mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(document.querySelector('img[src="x"]')).not.toBeInTheDocument()
  })

  it('calls DeleteSession with the family when Revoke is clicked', async () => {
    mockAuth()
    mockSessions([otherSession])
    const deleteMutateAsync = mockDeleteSession()
    mockLogoutAll()

    renderAccountSessions()

    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }))

    await waitFor(() =>
      expect(deleteMutateAsync).toHaveBeenCalledWith({ family: 'family-other' }),
    )
  })

  it('calls LogoutAll when "Log out everywhere" is clicked', async () => {
    mockAuth()
    mockSessions([currentSession, otherSession])
    mockDeleteSession()
    const logoutAllMutateAsync = mockLogoutAll()

    renderAccountSessions()

    await userEvent.click(screen.getByRole('button', { name: 'Log out everywhere' }))

    await waitFor(() => expect(logoutAllMutateAsync).toHaveBeenCalled())
  })

  it('shows a failure toast (and does not crash) when revoke rejects with a 500', async () => {
    mockAuth()
    mockSessions([otherSession])
    const deleteMutateAsync = mockDeleteSession(
      vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })),
    )
    mockLogoutAll()

    renderAccountSessions()

    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }))

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith({ family: 'family-other' }))
    await waitFor(() => expect(screen.getByText("Couldn't revoke session")).toBeInTheDocument())
  })

  it('navigates to /login when revoke rejects with a 401', async () => {
    mockAuth()
    mockSessions([otherSession])
    const deleteMutateAsync = mockDeleteSession(
      vi.fn().mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' })),
    )
    mockLogoutAll()

    renderAccountSessions()

    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }))

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith({ family: 'family-other' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
  })
})

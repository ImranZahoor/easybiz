import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'

const refreshAccessToken = vi.fn()
const setAccessToken = vi.fn()
const easybizCoreApiAuthMe = vi.fn()
const loginMutateAsync = vi.fn()
const logoutMutateAsync = vi.fn()

vi.mock('@easybiz/api-client', () => ({
  refreshAccessToken: (...args: unknown[]) => refreshAccessToken(...args),
  setAccessToken: (...args: unknown[]) => setAccessToken(...args),
  easybizCoreApiAuthMe: (...args: unknown[]) => easybizCoreApiAuthMe(...args),
  useEasybizCoreApiAuthLogin: () => ({ mutateAsync: loginMutateAsync }),
  useEasybizCoreApiAuthLogout: () => ({ mutateAsync: logoutMutateAsync }),
}))

function Probe() {
  const { status, hasPermission } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="has-perm">
        {hasPermission('timesheets.entry.read') ? 'yes' : 'no'}
      </span>
    </div>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AuthProvider', () => {
  it('restores a session on mount when refresh succeeds', async () => {
    refreshAccessToken.mockResolvedValue('token-123')
    easybizCoreApiAuthMe.mockResolvedValue({
      id: 'u1',
      email: 'sam@acme.test',
      permissions: ['timesheets.entry.read'],
      menu: [],
    })

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(screen.getByTestId('status')).toHaveTextContent('loading')

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authed'))
    expect(screen.getByTestId('has-perm')).toHaveTextContent('yes')
    expect(setAccessToken).toHaveBeenCalledWith('token-123')
  })

  it('falls back to anon when refresh fails', async () => {
    refreshAccessToken.mockRejectedValue(new Error('no session'))

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anon'))
    expect(easybizCoreApiAuthMe).not.toHaveBeenCalled()
  })
})

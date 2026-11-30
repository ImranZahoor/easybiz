import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import { PlatformAuthProvider, usePlatformAuth } from './PlatformAuthContext'

const setPlatformToken = vi.fn()
const easybizCorePlatformApiAuthMe = vi.fn()
const loginMutateAsync = vi.fn()

vi.mock('@easybiz/api-client', () => ({
  setPlatformToken: (...args: unknown[]) => setPlatformToken(...args),
  easybizCorePlatformApiAuthMe: (...args: unknown[]) => easybizCorePlatformApiAuthMe(...args),
  useEasybizCorePlatformApiAuthLogin: () => ({ mutateAsync: loginMutateAsync }),
}))

function Probe() {
  const { status, me, login, logout } = usePlatformAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="me">{me ? me.email : ''}</span>
      <button onClick={() => void login('sam@acme.test', 'secret')}>login</button>
      <button onClick={() => logout()}>logout</button>
    </div>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('PlatformAuthProvider', () => {
  it('is anon on mount with no token, and never calls /me unprompted', async () => {
    render(
      <PlatformAuthProvider>
        <Probe />
      </PlatformAuthProvider>,
    )

    expect(screen.getByTestId('status')).toHaveTextContent('anon')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(easybizCorePlatformApiAuthMe).not.toHaveBeenCalled()
  })

  it('login() sets the token, loads /me, and transitions to authed', async () => {
    loginMutateAsync.mockResolvedValue({ access_token: 'tok-123', expires_in: 3600 })
    easybizCorePlatformApiAuthMe.mockResolvedValue({ id: 'p1', email: 'sam@acme.test' })

    render(
      <PlatformAuthProvider>
        <Probe />
      </PlatformAuthProvider>,
    )

    fireEvent.click(screen.getByText('login'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authed'))
    expect(setPlatformToken).toHaveBeenCalledWith('tok-123')
    expect(screen.getByTestId('me')).toHaveTextContent('sam@acme.test')
  })

  it('rethrows on login failure and stays anon', async () => {
    loginMutateAsync.mockRejectedValue(new Error('bad credentials'))

    function FailingLoginProbe() {
      const { status, login } = usePlatformAuth()
      return (
        <div>
          <span data-testid="status">{status}</span>
          <button
            onClick={() => {
              login('sam@acme.test', 'wrong').catch(() => {})
            }}
          >
            login
          </button>
        </div>
      )
    }

    render(
      <PlatformAuthProvider>
        <FailingLoginProbe />
      </PlatformAuthProvider>,
    )

    fireEvent.click(screen.getByText('login'))

    await waitFor(() => expect(loginMutateAsync).toHaveBeenCalled())
    expect(screen.getByTestId('status')).toHaveTextContent('anon')
    expect(easybizCorePlatformApiAuthMe).not.toHaveBeenCalled()
  })

  it('clears the token and rethrows when /me fails after login', async () => {
    loginMutateAsync.mockResolvedValue({ access_token: 'tok-123', expires_in: 3600 })
    easybizCorePlatformApiAuthMe.mockRejectedValue(new Error('me failed'))

    function FailingMeProbe() {
      const { status, login } = usePlatformAuth()
      return (
        <div>
          <span data-testid="status">{status}</span>
          <button
            onClick={() => {
              login('sam@acme.test', 'secret').catch(() => {})
            }}
          >
            login
          </button>
        </div>
      )
    }

    render(
      <PlatformAuthProvider>
        <FailingMeProbe />
      </PlatformAuthProvider>,
    )

    fireEvent.click(screen.getByText('login'))

    await waitFor(() => expect(easybizCorePlatformApiAuthMe).toHaveBeenCalled())
    await waitFor(() => expect(setPlatformToken).toHaveBeenCalledWith(null))
    expect(screen.getByTestId('status')).toHaveTextContent('anon')
  })

  it('logout() clears the token and returns to anon', async () => {
    loginMutateAsync.mockResolvedValue({ access_token: 'tok-123', expires_in: 3600 })
    easybizCorePlatformApiAuthMe.mockResolvedValue({ id: 'p1', email: 'sam@acme.test' })

    render(
      <PlatformAuthProvider>
        <Probe />
      </PlatformAuthProvider>,
    )

    fireEvent.click(screen.getByText('login'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authed'))

    fireEvent.click(screen.getByText('logout'))

    expect(screen.getByTestId('status')).toHaveTextContent('anon')
    expect(setPlatformToken).toHaveBeenCalledWith(null)
  })
})

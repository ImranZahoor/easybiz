import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { PlatformLogin } from './PlatformLogin'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'

const navigateMock = vi.fn()

vi.mock('./PlatformAuthContext', async () => {
  const actual = await vi.importActual<typeof import('./PlatformAuthContext')>(
    './PlatformAuthContext',
  )
  return { ...actual, usePlatformAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

function mockAuth(login: PlatformAuthContextValue['login']) {
  vi.mocked(usePlatformAuth).mockReturnValue({
    status: 'anon',
    me: null,
    login,
    logout: vi.fn(),
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('PlatformLogin', () => {
  it('logs in and navigates to /tenants on success', async () => {
    const login = vi.fn().mockResolvedValue(undefined)
    mockAuth(login)

    render(
      <MemoryRouter>
        <PlatformLogin />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Operator email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith('sam@acme.test', 'correct-password'),
    )
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/tenants'))
  })

  it('shows the inline error and does not navigate when login rejects with a 401', async () => {
    const { ApiError } = await import('@easybiz/api-client')
    const login = vi
      .fn()
      .mockRejectedValue(
        new ApiError({ status: 401, code: 'auth.invalid_credentials', detail: 'Invalid credentials' }),
      )
    mockAuth(login)

    render(
      <MemoryRouter>
        <PlatformLogin />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Operator email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(screen.getByText('Invalid credentials')).toBeInTheDocument())
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('shows the location state message as an info banner (e.g. after setting a password)', () => {
    mockAuth(vi.fn())

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/login', state: { message: 'Password set — please log in' } }]}
      >
        <PlatformLogin />
      </MemoryRouter>,
    )

    expect(screen.getByText('Password set — please log in')).toBeInTheDocument()
  })
})

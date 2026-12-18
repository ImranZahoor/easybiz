import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Login } from './Login'
import { useAuth, type AuthContextValue } from '../auth/AuthContext'

const navigateMock = vi.fn()

vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return actual
})

function mockLogin(login: AuthContextValue['login']) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'anon',
    me: null,
    permissions: new Set(),
    login,
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(false),
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Login', () => {
  it('shows the inline credential error when login rejects with a 401', async () => {
    const { ApiError } = await import('@easybiz/api-client')
    const login = vi
      .fn()
      .mockRejectedValue(
        new ApiError({ status: 401, code: 'auth.invalid_credentials', detail: 'Invalid credentials' }),
      )
    mockLogin(login)

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() =>
      expect(screen.getByText("Email and password don't match")).toBeInTheDocument(),
    )
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('navigates to the start page (Home when unset) on a successful login', async () => {
    const login = vi.fn().mockResolvedValue({ id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false })
    mockLogin(login)

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('sam@acme.test', 'correct-password'))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/', { replace: true }))
  })

  it('navigates to the stored start page when it is a current menu route', async () => {
    localStorage.setItem('easybiz-start-page', '/timesheets')
    const login = vi.fn().mockResolvedValue({
      id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [],
      menu: [{ module: 'timesheets', label: 'Timesheets', route: '/timesheets' }],
    })
    mockLogin(login)

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/timesheets', { replace: true }))
    localStorage.removeItem('easybiz-start-page')
  })

  it('navigates to the intended path from router state on success', async () => {
    const login = vi.fn().mockResolvedValue(undefined)
    mockLogin(login)

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/login', state: { from: { pathname: '/timesheets/review' } } }]}
      >
        <Login />
      </MemoryRouter>,
    )

    await userEvent.type(screen.getByLabelText('Email'), 'sam@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/timesheets/review', { replace: true }),
    )
  })

  it('shows the one-off info message from router state (e.g. after accepting an invite)', () => {
    mockLogin(vi.fn())

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/login', state: { message: 'Password set — please log in' } }]}
      >
        <Login />
      </MemoryRouter>,
    )

    expect(screen.getByText('Password set — please log in')).toBeInTheDocument()
  })
})

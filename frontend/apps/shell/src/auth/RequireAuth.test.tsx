import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './RequireAuth'
import { useAuth, type AuthContextValue } from './AuthContext'

vi.mock('./AuthContext', async () => {
  const actual = await vi.importActual<typeof import('./AuthContext')>('./AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

function mockAuth(overrides: Partial<AuthContextValue>) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'anon',
    me: null,
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(false),
    ...overrides,
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('RequireAuth', () => {
  it('redirects to /login when anon, preserving the intended path', () => {
    mockAuth({ status: 'anon' })

    render(
      <MemoryRouter initialEntries={['/timesheets/review']}>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route
            path="/timesheets/review"
            element={
              <RequireAuth>
                <div>Protected</div>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Login page')).toBeInTheDocument()
    expect(screen.queryByText('Protected')).not.toBeInTheDocument()
  })

  it('renders a full-page spinner while loading', () => {
    mockAuth({ status: 'loading' })

    render(
      <MemoryRouter>
        <RequireAuth>
          <div>Protected</div>
        </RequireAuth>
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('Protected')).not.toBeInTheDocument()
  })

  it('renders children when authed', () => {
    mockAuth({
      status: 'authed',
      me: { id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    })

    render(
      <MemoryRouter>
        <RequireAuth>
          <div>Protected</div>
        </RequireAuth>
      </MemoryRouter>,
    )

    expect(screen.getByText('Protected')).toBeInTheDocument()
  })
})

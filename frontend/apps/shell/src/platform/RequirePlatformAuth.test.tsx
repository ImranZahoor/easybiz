import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RequirePlatformAuth } from './RequirePlatformAuth'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'

vi.mock('./PlatformAuthContext', async () => {
  const actual = await vi.importActual<typeof import('./PlatformAuthContext')>(
    './PlatformAuthContext',
  )
  return { ...actual, usePlatformAuth: vi.fn() }
})

function mockAuth(overrides: Partial<PlatformAuthContextValue>) {
  vi.mocked(usePlatformAuth).mockReturnValue({
    status: 'anon',
    me: null,
    login: vi.fn(),
    logout: vi.fn(),
    ...overrides,
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('RequirePlatformAuth', () => {
  it('redirects to /login when anon', () => {
    mockAuth({ status: 'anon' })

    render(
      <MemoryRouter initialEntries={['/tenants']}>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route
            path="/tenants"
            element={
              <RequirePlatformAuth>
                <div>Protected</div>
              </RequirePlatformAuth>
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
        <RequirePlatformAuth>
          <div>Protected</div>
        </RequirePlatformAuth>
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('Protected')).not.toBeInTheDocument()
  })

  it('renders children when authed', () => {
    mockAuth({ status: 'authed', me: { id: 'p1', email: 'sam@acme.test' } })

    render(
      <MemoryRouter>
        <RequirePlatformAuth>
          <div>Protected</div>
        </RequirePlatformAuth>
      </MemoryRouter>,
    )

    expect(screen.getByText('Protected')).toBeInTheDocument()
  })
})

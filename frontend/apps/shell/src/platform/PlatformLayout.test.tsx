import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PlatformLayout } from './PlatformLayout'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'

vi.mock('./PlatformAuthContext', async () => {
  const actual = await vi.importActual<typeof import('./PlatformAuthContext')>('./PlatformAuthContext')
  return { ...actual, usePlatformAuth: vi.fn() }
})

function mockAuth(overrides: Partial<PlatformAuthContextValue>) {
  vi.mocked(usePlatformAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'p1', email: 'sam@acme.test' },
    login: vi.fn(),
    logout: vi.fn(),
    ...overrides,
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderLayout(initialPath = '/tenants') {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<PlatformLayout />}>
          <Route path="tenants" element={<div>Tenants page</div>} />
          <Route path="operators" element={<div>Operators page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('PlatformLayout', () => {
  it('renders the easybiz wordmark and the PLATFORM badge', () => {
    mockAuth({})

    renderLayout()

    expect(screen.getByText('easybiz')).toBeInTheDocument()
    expect(screen.getByText('Platform')).toBeInTheDocument()
  })

  it('renders the fixed platform nav items', () => {
    mockAuth({})

    renderLayout()

    expect(screen.getByRole('button', { name: /^Tenants/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Module catalog/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Operators/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Audit log/ })).toBeInTheDocument()
  })

  it('renders the routed child via Outlet', () => {
    mockAuth({})

    renderLayout('/tenants')

    expect(screen.getByText('Tenants page')).toBeInTheDocument()
  })

  it('navigates when a sidebar item is selected', async () => {
    mockAuth({})

    renderLayout('/tenants')

    await userEvent.click(screen.getByRole('button', { name: /^Operators/ }))

    expect(screen.getByText('Operators page')).toBeInTheDocument()
  })

  it("shows the operator's initials in the avatar, derived from me.email", () => {
    mockAuth({ me: { id: 'p1', email: 'sam@acme.test' } })

    renderLayout()

    expect(screen.getByRole('img', { name: 'sam@acme.test' })).toHaveTextContent('S')
  })

  it('shows the signed-in identity and calls logout from the account menu', async () => {
    const logout = vi.fn()
    mockAuth({ logout })

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByText('sam@acme.test')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Logout' }))

    expect(logout).toHaveBeenCalledTimes(1)
  })
})

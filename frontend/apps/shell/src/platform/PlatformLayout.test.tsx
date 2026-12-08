import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PlatformLayout } from './PlatformLayout'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'
import { mockBreakpoint } from '../testing/mockMatchMedia'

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
  vi.unstubAllGlobals()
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

describe('PlatformLayout responsive shell', () => {
  it('renders the full static sidebar and no hamburger on desktop (existing behavior, unaffected by the mock)', () => {
    mockBreakpoint('desktop')
    mockAuth({})

    renderLayout()

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open navigation' })).not.toBeInTheDocument()
  })

  it('defaults the sidebar to the collapsed icon rail on tablet', () => {
    mockBreakpoint('tablet')
    mockAuth({})

    renderLayout()

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    expect(document.querySelectorAll('p.uppercase').length).toBe(0)
    expect(screen.queryByRole('button', { name: 'Open navigation' })).not.toBeInTheDocument()
  })

  it('hides the static sidebar and shows the hamburger on mobile', () => {
    mockBreakpoint('mobile')
    mockAuth({})

    renderLayout()

    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument()
  })

  it('opens the drawer from the hamburger, showing the platform nav and Logout', async () => {
    mockBreakpoint('mobile')
    mockAuth({})

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))

    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(within(dialog).getByRole('button', { name: /^Operators/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Logout' })).toBeInTheDocument()
  })

  it('closes the drawer on Escape', async () => {
    mockBreakpoint('mobile')
    mockAuth({})

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('navigates and closes the drawer when a nav item is selected', async () => {
    mockBreakpoint('mobile')
    mockAuth({})

    renderLayout('/tenants')

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    await userEvent.click(within(dialog).getByRole('button', { name: /^Operators/ }))

    expect(screen.getByText('Operators page')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

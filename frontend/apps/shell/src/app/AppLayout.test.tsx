import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { useAuth, type AuthContextValue } from '../auth/AuthContext'

vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

function mockAuth(overrides: Partial<AuthContextValue>) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: {
      id: 'u1',
      email: 'sam@acme.test',
      permissions: [],
      menu: [
        { module: 'timesheets', label: 'Timesheets', route: '/timesheets' },
        { module: 'core', label: 'Users', route: '/users' },
      ],
    },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderLayout(initialPath = '/timesheets') {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<AppLayout />}>
          <Route path="timesheets" element={<div>Timesheets page</div>} />
          <Route path="users" element={<div>Users page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('AppLayout', () => {
  it("renders exactly me.menu's items — a module absent from the menu is not rendered", () => {
    mockAuth({})

    renderLayout()

    expect(screen.getByRole('button', { name: /^Timesheets/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Users/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Modules/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Projects/ })).not.toBeInTheDocument()
  })

  it('renders the routed child via Outlet', () => {
    mockAuth({})

    renderLayout('/timesheets')

    expect(screen.getByText('Timesheets page')).toBeInTheDocument()
  })

  it('navigates when a sidebar item is selected', async () => {
    mockAuth({})

    renderLayout('/timesheets')

    await userEvent.click(screen.getByRole('button', { name: /^Users/ }))

    expect(screen.getByText('Users page')).toBeInTheDocument()
  })

  it('shows the signed-in identity and calls logout from the account menu', async () => {
    const logout = vi.fn().mockResolvedValue(undefined)
    mockAuth({ logout })

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByText('sam@acme.test')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Logout' }))

    expect(logout).toHaveBeenCalledTimes(1)
  })
})

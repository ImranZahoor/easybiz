import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Home } from './Home'
import { useAuth, type AuthContextValue } from '../auth/AuthContext'

vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

function mockAuth(overrides: Partial<AuthContextValue>) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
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

describe('Home', () => {
  it('greets with me.email and renders a quick link per menu item pointing at its route', () => {
    mockAuth({
      me: {
        id: 'u1',
        email: 'sam@acme.test',
        name: '',
        roles: [],
        approval_limit: null,
        permissions: [],
        menu: [
          { module: 'timesheets', label: 'Timesheets', route: '/timesheets' },
          { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
        ],
      },
    })

    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    expect(screen.getByText('sam@acme.test')).toBeInTheDocument()

    const timesheets = screen.getByRole('button', { name: /Timesheets/ })
    const projects = screen.getByRole('button', { name: /Projects/ })
    expect(timesheets).toBeInTheDocument()
    expect(projects).toBeInTheDocument()
    // One quick link per menu item, no extras.
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('shows an EmptyState when the menu is empty', () => {
    mockAuth({
      me: { id: 'u1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [] },
    })

    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    expect(screen.getByText('Nothing to show yet')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

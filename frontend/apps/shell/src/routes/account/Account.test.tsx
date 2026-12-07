import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { type MeOut, type PermissionGroupOut } from '@easybiz/api-client'
import { ToastProvider, useTheme } from '@easybiz/ui'
import { useEasybizCoreApiAuthChangePassword } from '@easybiz/api-client'
import { Account } from './Account'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { usePermissionCatalog } from '../roles/roleAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('../roles/roleAdmin', async () => {
  const actual = await vi.importActual<typeof import('../roles/roleAdmin')>('../roles/roleAdmin')
  return { ...actual, usePermissionCatalog: vi.fn() }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizCoreApiAuthChangePassword: vi.fn() }
})

vi.mock('@easybiz/ui', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/ui')>('@easybiz/ui')
  return { ...actual, useTheme: vi.fn() }
})

// The Sessions tab body fetches via react-query; stub its hooks so the panel renders network-free.
vi.mock('../admin/authSessions', () => ({
  useSessions: () => ({ data: [], isLoading: false, refetch: vi.fn() }),
  useDeleteSession: () => ({ mutateAsync: vi.fn() }),
  useLogoutAll: () => ({ mutateAsync: vi.fn() }),
  formatSessionDate: (value: string) => value,
}))

const catalog: PermissionGroupOut[] = [
  { module: 'timesheets', permissions: [{ code: 'timesheets.entry.approve', description: 'Approve or reject entries' }] },
]

const me: MeOut = {
  id: 'user-1',
  email: 'sam@acme.test',
  name: 'Sam Rivera',
  roles: ['approver'],
  approval_limit: 8,
  permissions: ['timesheets.entry.approve'],
  menu: [{ module: 'home', label: 'Home', route: '/' }],
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me,
    permissions: new Set(me.permissions),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (code: string) => me.permissions.includes(code),
    ...overrides,
  })
}

beforeEach(() => {
  localStorage.clear()
  mockAuth()
  vi.mocked(usePermissionCatalog).mockReturnValue({ data: catalog } as unknown as ReturnType<typeof usePermissionCatalog>)
  vi.mocked(useTheme).mockReturnValue({ theme: 'light', preference: 'light', setPreference: vi.fn(), setTheme: vi.fn() })
  vi.mocked(useEasybizCoreApiAuthChangePassword).mockReturnValue({
    mutateAsync: vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useEasybizCoreApiAuthChangePassword>)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Account', () => {
  it('renders the header (name + email) and the Profile tab by default', () => {
    render(
      <MemoryRouter initialEntries={['/account']}>
        <ToastProvider>
          <Account />
        </ToastProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Sam Rivera' })).toBeInTheDocument()
    expect(screen.getAllByText('sam@acme.test').length).toBeGreaterThan(0)
    expect(screen.getByRole('tab', { name: 'Profile' })).toBeInTheDocument()
    // Profile tab body is visible without any interaction.
    expect(screen.getByText('Your access')).toBeInTheDocument()
  })

  it('selects the tab named by the route (deep link)', () => {
    render(
      <MemoryRouter initialEntries={['/account/sessions']}>
        <ToastProvider>
          <Account />
        </ToastProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('tab', { name: 'Sessions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'false')
  })

  it('deep-links to the Access tab', () => {
    render(
      <MemoryRouter initialEntries={['/account/access']}>
        <ToastProvider>
          <Account />
        </ToastProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('tab', { name: 'Access' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'false')
  })

  it('deep-links to the Preferences tab', () => {
    render(
      <MemoryRouter initialEntries={['/account/preferences']}>
        <ToastProvider>
          <Account />
        </ToastProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('tab', { name: 'Preferences' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'false')
  })
})

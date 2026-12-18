import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider } from 'react-router-dom'
import {
  ApiError,
  useEasybizCoreApiCoreRoutesContext,
  useEasybizModulesTimesheetsApiListEntries,
  type ContextOut,
} from '@easybiz/api-client'
import { ThemeProvider } from '@easybiz/ui'
import { AppLayout } from './AppLayout'
import { ErrorBoundary } from './ErrorBoundary'
import { useAuth, type AuthContextValue } from '../auth/AuthContext'
import { mockBreakpoint } from '../testing/mockMatchMedia'
import { useNotifications } from '../routes/home/notifications'
import { usePendingLeaveCount, useExpiringDocumentsCount } from '../routes/hrms/hrBadges'

vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return {
    ...actual,
    useEasybizCoreApiCoreRoutesContext: vi.fn(),
    useEasybizModulesTimesheetsApiListEntries: vi.fn(),
  }
})

vi.mock('../routes/home/notifications', () => ({ useNotifications: vi.fn() }))
vi.mock('../routes/admin/authSessions', () => ({ useSessions: () => ({ data: undefined }) }))
vi.mock('../routes/hrms/hrBadges', () => ({ usePendingLeaveCount: vi.fn(), useExpiringDocumentsCount: vi.fn() }))
vi.mock('../routes/myhr/myPhoto', () => ({ useMyPhotoUrl: () => ({ url: null }) }))

function mockAuth(overrides: Partial<AuthContextValue>) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: {
      id: 'u1',
      email: 'sam@acme.test',
      name: '',
      roles: [],
      approval_limit: null,
      email_verified: false,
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

/** Defaults to a loading/no-data context — the tenant header line is absent unless a test overrides it. */
function mockContext(data?: ContextOut) {
  vi.mocked(useEasybizCoreApiCoreRoutesContext).mockReturnValue({
    data,
  } as unknown as ReturnType<typeof useEasybizCoreApiCoreRoutesContext>)
}

/** The Review-queue waiting-count query — defaults to no data (no badge) so no QueryClientProvider is needed. */
function mockWaitingEntries(data?: unknown[]) {
  vi.mocked(useEasybizModulesTimesheetsApiListEntries).mockReturnValue({
    data,
  } as unknown as ReturnType<typeof useEasybizModulesTimesheetsApiListEntries>)
}

/** The notifications-bell data — defaults to nothing waiting so untouched tests see no badge/panel content. */
function mockNotifications(overrides: Partial<ReturnType<typeof useNotifications>> = {}) {
  vi.mocked(useNotifications).mockReturnValue({ needsYou: [], updates: [], unreadCount: 0, markRead: vi.fn(), markAllRead: vi.fn(), ...overrides })
}

/** The HR nav-badge counts — default to undefined (no badge) so untouched tests see none. */
function mockHrBadges({ pendingLeave, expiringDocs }: { pendingLeave?: number; expiringDocs?: number } = {}) {
  vi.mocked(usePendingLeaveCount).mockReturnValue(pendingLeave)
  vi.mocked(useExpiringDocumentsCount).mockReturnValue(expiringDocs)
}

beforeEach(() => {
  mockContext()
  mockWaitingEntries()
  mockNotifications()
  mockHrBadges()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function renderLayout(initialPath = '/timesheets') {
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/" element={<AppLayout />}>
            <Route path="timesheets" element={<div>Timesheets page</div>} />
            <Route path="users" element={<div>Users page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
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

  it('badges the Review-queue nav item with the waiting count when present', () => {
    mockAuth({
      me: {
        id: 'u1',
        email: 'sam@acme.test',
        name: '',
        roles: [],
        approval_limit: null,
        email_verified: false,
        permissions: ['*'],
        menu: [
          { module: 'timesheets', label: 'My time', route: '/timesheets' },
          { module: 'timesheets', label: 'Review queue', route: '/timesheets/review' },
        ],
      },
    })
    mockWaitingEntries([{}, {}, {}])

    renderLayout()

    expect(screen.getByRole('button', { name: /Review queue 3/ })).toBeInTheDocument()
  })

  it('shows no Review-queue badge when nothing is waiting', () => {
    mockAuth({
      me: {
        id: 'u1',
        email: 'sam@acme.test',
        name: '',
        roles: [],
        approval_limit: null,
        email_verified: false,
        permissions: ['*'],
        menu: [{ module: 'timesheets', label: 'Review queue', route: '/timesheets/review' }],
      },
    })
    mockWaitingEntries([])

    renderLayout()

    expect(screen.getByRole('button', { name: 'Review queue' })).toBeInTheDocument()
  })

  it('badges the HR Leave-inbox and Compliance nav items with their counts', () => {
    mockAuth({
      me: {
        id: 'u1',
        email: 'sam@acme.test',
        name: '',
        roles: [],
        approval_limit: null,
        email_verified: false,
        permissions: ['*'],
        menu: [
          { module: 'hr', label: 'Leave inbox', route: '/hrms/leave' },
          { module: 'hr', label: 'Compliance', route: '/hrms/compliance' },
        ],
      },
    })
    mockHrBadges({ pendingLeave: 4, expiringDocs: 2 })

    renderLayout()

    expect(screen.getByRole('button', { name: /Leave inbox 4/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Compliance 2/ })).toBeInTheDocument()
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

    await userEvent.click(screen.getByRole('menuitem', { name: 'Log out' }))

    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('navigates to /account from the account menu and closes it', async () => {
    mockAuth({})

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Profile' }))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes the account menu on Escape and returns focus to the trigger', async () => {
    mockAuth({})

    renderLayout()

    const trigger = screen.getByRole('button', { name: 'Account menu' })
    await userEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('closes the account menu on an outside click', async () => {
    mockAuth({})

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    // A mousedown anywhere outside the menu + trigger dismisses it.
    await userEvent.click(screen.getByRole('main'))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('always renders the "easybiz" wordmark, even before the tenant context resolves', () => {
    mockAuth({})
    mockContext(undefined)

    renderLayout()

    expect(screen.getByText('easybiz')).toBeInTheDocument()
  })

  it('renders the tenant name + domain once the context query resolves, without crashing on a bare context fetch', () => {
    mockAuth({})
    mockContext({ tenant: { slug: 'acme', name: 'Acme Corp' }, enabled_modules: [] })

    renderLayout()

    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('acme.easybiz.com')).toBeInTheDocument()
  })

  it('passes throwOnError: false to the context hook so a fetch failure degrades to no tenant line', () => {
    mockAuth({})
    mockContext(undefined)

    renderLayout()

    expect(useEasybizCoreApiCoreRoutesContext).toHaveBeenCalledWith({ query: { throwOnError: false } })
    expect(screen.getByText('easybiz')).toBeInTheDocument()
  })

  it('keeps the shell (sidebar) and renders the error page in the content area on a thrown error', () => {
    mockAuth({})

    function Throws(): never {
      throw new ApiError({ status: 404, code: 'module.not_enabled', detail: "Expenses isn't turned on" })
    }

    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <AppLayout />,
          children: [{ path: 'boom', element: <Throws />, errorElement: <ErrorBoundary /> }],
        },
      ],
      { initialEntries: ['/boom'] },
    )

    render(<RouterProvider router={router} />)

    // The error page renders...
    expect(screen.getByText("This isn't here anymore")).toBeInTheDocument()
    // ...while the shell's sidebar nav is still mounted.
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
  })
})

describe('AppLayout notifications bell', () => {
  it('shows the unread count badge on the bell', () => {
    mockAuth({})
    mockNotifications({
      needsYou: [{ id: 'review', title: 'x', time: 'Now', read: false, route: '/timesheets/review' }],
      unreadCount: 1,
    })

    renderLayout()

    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
  })

  it('shows no badge when there is nothing to action', () => {
    mockAuth({})

    renderLayout()

    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('opens the panel from the bell, showing Needs you and Updates sections', async () => {
    mockAuth({})
    mockNotifications({
      needsYou: [{ id: 'review', title: '3 entries waiting', time: 'Now', read: false, route: '/timesheets/review' }],
      updates: [{ id: 'a-0', title: 'user.created', time: '5m ago', read: true, route: '/audit-log' }],
      unreadCount: 1,
    })

    renderLayout()
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }))

    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.getByText('Needs you')).toBeInTheDocument()
    expect(screen.getByText('3 entries waiting')).toBeInTheDocument()
    expect(screen.getByText('Updates')).toBeInTheDocument()
    expect(screen.getByText('user.created')).toBeInTheDocument()
  })

  it('shows an all-caught-up empty state when both sections are empty', async () => {
    mockAuth({})

    renderLayout()
    await userEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    expect(screen.getByText("You're all caught up")).toBeInTheDocument()
  })

  it('navigates to the notification route and closes the panel on select', async () => {
    mockAuth({})
    mockNotifications({
      needsYou: [{ id: 'review', title: '3 entries waiting', time: 'Now', read: false, route: '/timesheets/review' }],
      unreadCount: 1,
    })

    renderLayout('/users')
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }))
    await userEvent.click(screen.getByRole('button', { name: /3 entries waiting/ }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('AppLayout responsive shell', () => {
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
    // Collapsed renders no uppercase group-label headings.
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

  it('opens the drawer from the hamburger, showing nav items and Logout', async () => {
    mockBreakpoint('mobile')
    mockAuth({})

    renderLayout()

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))

    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(within(dialog).getByRole('button', { name: /^Users/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Log out' })).toBeInTheDocument()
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

    renderLayout('/timesheets')

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    await userEvent.click(within(dialog).getByRole('button', { name: /^Users/ }))

    expect(screen.getByText('Users page')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

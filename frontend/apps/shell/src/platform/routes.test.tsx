import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Outlet, useRoutes, type RouteObject } from 'react-router-dom'
import { platformChildRoutes, platformRoutes } from './routes'
import { usePlatformAuth, type PlatformAuthContextValue } from './PlatformAuthContext'

vi.mock('./PlatformAuthContext', async () => {
  const actual = await vi.importActual<typeof import('./PlatformAuthContext')>('./PlatformAuthContext')
  return { ...actual, usePlatformAuth: vi.fn() }
})

vi.mock('./PlatformLogin', () => ({ PlatformLogin: () => <div>LOGIN</div> }))

// TenantsList has its own dedicated test suite (TenantsList.test.tsx) and needs a react-query
// client it doesn't get here — route-level tests only care about which element a path resolves to.
vi.mock('./TenantsList', () => ({ TenantsList: () => <div>TENANTS LIST</div> }))

// TenantDetail has its own dedicated test suite (TenantDetail.test.tsx) and needs a
// react-query client it doesn't get here — route-level tests only care about which
// element a path resolves to.
vi.mock('./TenantDetail', () => ({ TenantDetail: () => <div>TENANT DETAIL</div> }))

// CreateTenant has its own dedicated test suite (CreateTenant.test.tsx) — route-level
// tests only care about which element a path resolves to.
vi.mock('./CreateTenant', () => ({ CreateTenant: () => <div>CREATE TENANT</div> }))

// Operators has its own dedicated test suite (Operators.test.tsx) and needs a
// react-query client it doesn't get here — route-level tests only care about which
// element a path resolves to.
vi.mock('./Operators', () => ({ Operators: () => <div>OPERATORS</div> }))

// AuditLog has its own dedicated test suite (AuditLog.test.tsx) and needs a
// react-query client it doesn't get here — route-level tests only care about which
// element a path resolves to.
vi.mock('./AuditLog', () => ({ AuditLog: () => <div>AUDIT LOG</div> }))

// ModuleCatalog has its own dedicated test suite (ModuleCatalog.test.tsx) and needs a
// react-query client it doesn't get here — route-level tests only care about which
// element a path resolves to.
vi.mock('./ModuleCatalog', () => ({ ModuleCatalog: () => <div>MODULE CATALOG</div> }))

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

// `useRoutes` renders a RouteObject[] inside the ambient router context without
// spinning up a data router — `createMemoryRouter`/`RouterProvider` chokes on the
// <Navigate> inside RequirePlatformAuth in this test environment (same reason the
// tenant RequireAuth/ErrorBoundary tests use plain MemoryRouter rather than a data router).
function RouteTree({ routes }: { routes: RouteObject[] }) {
  return useRoutes(routes)
}

function renderAt(routes: RouteObject[], path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RouteTree routes={routes} />
    </MemoryRouter>,
  )
}

describe('platformChildRoutes', () => {
  const wrapped: RouteObject[] = [{ path: '/', element: <Outlet />, children: platformChildRoutes }]

  it('resolves /tenants to the TenantsList screen', () => {
    renderAt(wrapped, '/tenants')
    expect(screen.getByText('TENANTS LIST')).toBeInTheDocument()
  })

  it('resolves /tenants/new to the CreateTenant screen', () => {
    renderAt(wrapped, '/tenants/new')
    expect(screen.getByText('CREATE TENANT')).toBeInTheDocument()
  })

  it('resolves /tenants/:slug to the TenantDetail screen', () => {
    renderAt(wrapped, '/tenants/acme')
    expect(screen.getByText('TENANT DETAIL')).toBeInTheDocument()
  })

  it('resolves /module-catalog to the ModuleCatalog screen', () => {
    renderAt(wrapped, '/module-catalog')
    expect(screen.getByText('MODULE CATALOG')).toBeInTheDocument()
  })

  it('resolves /operators to the Operators screen', () => {
    renderAt(wrapped, '/operators')
    expect(screen.getByText('OPERATORS')).toBeInTheDocument()
  })

  it('resolves /audit-log to the AuditLog screen', () => {
    renderAt(wrapped, '/audit-log')
    expect(screen.getByText('AUDIT LOG')).toBeInTheDocument()
  })

  it('renders NotFound for an unmatched path instead of white-screening', () => {
    renderAt(wrapped, '/does-not-exist')
    expect(screen.getByText('Page not found')).toBeInTheDocument()
  })

  it('redirects the index route to /tenants', () => {
    renderAt(wrapped, '/')
    expect(screen.getByText('TENANTS LIST')).toBeInTheDocument()
  })
})

describe('platformRoutes', () => {
  it('renders the login page at /login', () => {
    mockAuth({ status: 'anon' })

    renderAt(platformRoutes, '/login')

    expect(screen.getByText('LOGIN')).toBeInTheDocument()
  })

  it('redirects to /login for a guarded path while anon', () => {
    mockAuth({ status: 'anon' })

    renderAt(platformRoutes, '/tenants')

    expect(screen.getByText('LOGIN')).toBeInTheDocument()
  })

  it('renders NotFound inside the shell for an unknown path while authed', () => {
    mockAuth({ status: 'authed', me: { id: 'p1', email: 'sam@acme.test' } })

    renderAt(platformRoutes, '/does-not-exist')

    expect(screen.getByText('Page not found')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
  })
})

import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TenantOut } from '@easybiz/api-client'
import { TenantsList } from './TenantsList'
import { useTenantOverview, useTenants } from './tenants'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./tenants', async () => {
  const actual = await vi.importActual<typeof import('./tenants')>('./tenants')
  return { ...actual, useTenants: vi.fn(), useTenantOverview: vi.fn() }
})

function makeTenant(overrides: Partial<TenantOut> = {}): TenantOut {
  return {
    slug: 'acme',
    name: 'Acme Corp',
    schema_name: 'acme',
    is_active: true,
    created_at: '2026-09-02T10:00:00Z',
    domains: [{ domain: 'acme.easybiz.com', is_primary: true }],
    modules: [],
    member_count: 3,
    ...overrides,
  }
}

const acme = makeTenant()
const globex = makeTenant({
  slug: 'globex',
  name: 'Globex Inc',
  is_active: false,
  created_at: '2026-10-15T08:00:00Z',
  domains: [{ domain: 'globex.easybiz.com', is_primary: true }],
  modules: [
    { module: 'timesheets', status: 'enabled' },
    { module: 'hr', status: 'enabled' },
    { module: 'payroll', status: 'enabled' },
  ],
})

function mockTenants(items: TenantOut[], isLoading = false) {
  vi.mocked(useTenants).mockReturnValue({
    data: { count: items.length, items },
    isLoading,
  } as unknown as ReturnType<typeof useTenants>)
}

function mockOverview(overrides: Partial<{ tenants_total: number; tenants_active: number; tenants_suspended: number }> = {}) {
  vi.mocked(useTenantOverview).mockReturnValue({
    data: {
      tenants_total: 2,
      tenants_active: 1,
      tenants_suspended: 1,
      platform_admins: 1,
      modules_installed: 2,
      ...overrides,
    },
  } as unknown as ReturnType<typeof useTenantOverview>)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('TenantsList', () => {
  it('renders a row per tenant with name, slug, domain, module count, status, and created date', () => {
    mockTenants([acme, globex])
    mockOverview()

    render(<TenantsList />)

    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('acme')).toBeInTheDocument()
    expect(screen.getByText('acme.easybiz.com')).toBeInTheDocument()
    expect(screen.getByText('Globex Inc')).toBeInTheDocument()
    expect(screen.getByText('globex')).toBeInTheDocument()
    expect(screen.getByText('globex.easybiz.com')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument() // globex module count
    expect(screen.getByText('02 Sep 2026')).toBeInTheDocument()
    expect(screen.getByText('15 Oct 2026')).toBeInTheDocument()
    // Status chips read the tenant lifecycle — never the timesheet "Approved"/"Rejected" labels.
    expect(screen.queryByText('Approved')).not.toBeInTheDocument()
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument()
  })

  it('shows "—" as the primary domain for a tenant with no domains', () => {
    mockTenants([makeTenant({ slug: 'nodomains', name: 'No Domains Inc', domains: [] })])
    mockOverview({ tenants_total: 1, tenants_active: 1, tenants_suspended: 0 })

    render(<TenantsList />)

    expect(screen.getByText('No Domains Inc')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('shows tab counts from the overview', () => {
    mockTenants([acme, globex])
    mockOverview({ tenants_total: 2, tenants_active: 1, tenants_suspended: 1 })

    render(<TenantsList />)

    expect(screen.getByRole('tab', { name: /All/ })).toHaveTextContent('2')
    expect(screen.getByRole('tab', { name: /Active/ })).toHaveTextContent('1')
    expect(screen.getByRole('tab', { name: /Suspended/ })).toHaveTextContent('1')
  })

  it('shows only inactive rows on the Suspended tab', async () => {
    mockTenants([acme, globex])
    mockOverview()

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('tab', { name: /Suspended/ }))

    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument()
    expect(screen.getByText('Globex Inc')).toBeInTheDocument()
  })

  it('shows only active rows on the Active tab', async () => {
    mockTenants([acme, globex])
    mockOverview()

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('tab', { name: /Active/ }))

    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.queryByText('Globex Inc')).not.toBeInTheDocument()
  })

  it('narrows rows with the filter, combined with the active tab', async () => {
    mockTenants([acme, globex])
    mockOverview()

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('tab', { name: /Active/ }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter by name, slug, domain' }), 'globex')

    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument()
    expect(screen.queryByText('Globex Inc')).not.toBeInTheDocument()

    await userEvent.clear(screen.getByRole('textbox', { name: 'Filter by name, slug, domain' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter by name, slug, domain' }), 'acme')

    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
  })

  it('navigates to the tenant detail route on row click', async () => {
    mockTenants([acme])
    mockOverview()

    render(<TenantsList />)

    await userEvent.click(screen.getByText('Acme Corp'))

    expect(navigateMock).toHaveBeenCalledWith('/tenants/acme')
  })

  it('navigates to /tenants/new on "Create tenant"', async () => {
    mockTenants([acme])
    mockOverview()

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('button', { name: 'Create tenant' }))

    expect(navigateMock).toHaveBeenCalledWith('/tenants/new')
  })

  it('renders the EmptyState when there are no tenants', () => {
    mockTenants([])
    mockOverview({ tenants_total: 0, tenants_active: 0, tenants_suspended: 0 })

    render(<TenantsList />)

    expect(screen.getByText('No tenants yet')).toBeInTheDocument()
  })
})

import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { OverviewOut, TenantOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { TenantsList } from './TenantsList'
import { useTenantOverview, useTenants } from './tenants'

setupVirtualizerStub()

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./tenants', async () => {
  const actual = await vi.importActual<typeof import('./tenants')>('./tenants')
  return { ...actual, useTenants: vi.fn(), useTenantOverview: vi.fn() }
})

const acme: TenantOut = {
  slug: 'acme',
  name: 'Acme Corp',
  schema_name: 'tenant_acme',
  is_active: true,
  created_at: '2026-09-02T00:00:00Z',
  domains: [{ domain: 'acme.easybiz.com', is_primary: true }],
  modules: [
    { module: 'timesheets', status: 'enabled' },
    { module: 'hr', status: 'enabled' },
  ],
  member_count: 10,
}

const globex: TenantOut = {
  slug: 'globex',
  name: 'Globex Inc',
  schema_name: 'tenant_globex',
  is_active: true,
  created_at: '2026-08-01T00:00:00Z',
  domains: [{ domain: 'globex.example.com', is_primary: true }],
  modules: [{ module: 'timesheets', status: 'enabled' }],
  member_count: 5,
}

const initech: TenantOut = {
  slug: 'initech',
  name: 'Initech',
  schema_name: 'tenant_initech',
  is_active: false,
  created_at: '2026-07-15T00:00:00Z',
  domains: [{ domain: 'initech.easybiz.com', is_primary: true }],
  modules: [],
  member_count: 2,
}

const overview: OverviewOut = {
  tenants_total: 3,
  tenants_active: 2,
  tenants_suspended: 1,
  platform_admins: 1,
  modules_installed: 2,
}

function mockTenants(items: TenantOut[]) {
  vi.mocked(useTenants).mockReturnValue({
    data: { count: items.length, items },
    isLoading: false,
  } as unknown as ReturnType<typeof useTenants>)
}

function mockOverview(data: OverviewOut) {
  vi.mocked(useTenantOverview).mockReturnValue({
    data,
    isLoading: false,
  } as unknown as ReturnType<typeof useTenantOverview>)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('TenantsList', () => {
  it('renders the PageHeader with a Create tenant action that navigates to /tenants/new', async () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    expect(screen.getByRole('heading', { name: /^Tenants/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Create tenant' }))
    expect(navigateMock).toHaveBeenCalledWith('/tenants/new')
  })

  it('shows the 5 design columns', () => {
    mockTenants([acme])
    mockOverview(overview)

    render(<TenantsList />)

    for (const header of ['Tenant', 'Primary domain', 'Modules', 'Status', 'Created']) {
      expect(screen.getByText(header)).toBeInTheDocument()
    }
  })

  it('renders the tenant name + mono slug, primary domain, module count, and formatted date', () => {
    mockTenants([acme])
    mockOverview(overview)

    render(<TenantsList />)

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('Acme Corp')).toBeInTheDocument()
    expect(within(row).getByText('acme')).toBeInTheDocument()
    expect(within(row).getByText('acme.easybiz.com')).toBeInTheDocument()
    expect(within(row).getByText('2')).toBeInTheDocument()
    expect(within(row).getByText('02 Sep 2026')).toBeInTheDocument()
  })

  it('shows a status chip reading Active/Suspended, never Approved/Rejected', () => {
    mockTenants([acme, initech])
    mockOverview(overview)

    render(<TenantsList />)

    const table = within(screen.getByRole('table'))
    expect(table.getByText('Active')).toBeInTheDocument()
    expect(table.getByText('Suspended')).toBeInTheDocument()
    expect(table.queryByText('Approved')).not.toBeInTheDocument()
    expect(table.queryByText('Rejected')).not.toBeInTheDocument()
  })

  it('the Status column filter narrows to Suspended, then All restores every row', async () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('button', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('option', { name: 'Suspended' }))

    expect(screen.getByText('Initech')).toBeInTheDocument()
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument()
    expect(screen.queryByText('Globex Inc')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('combobox', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('option', { name: 'All' }))

    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('Globex Inc')).toBeInTheDocument()
    expect(screen.getByText('Initech')).toBeInTheDocument()
  })

  it('typing in the global search narrows rows by name, slug, or domain', async () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    await userEvent.type(screen.getByPlaceholderText('Filter by name, slug, domain'), 'globex')

    expect(screen.getByText('Globex Inc')).toBeInTheDocument()
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument()
    expect(screen.queryByText('Initech')).not.toBeInTheDocument()
  })

  it('clicking a row navigates to /tenants/<slug>', async () => {
    mockTenants([acme])
    mockOverview(overview)

    render(<TenantsList />)

    await userEvent.click(screen.getByTestId('datagrid-row'))
    expect(navigateMock).toHaveBeenCalledWith('/tenants/acme')
  })

  it('shows an EmptyState when there are no tenants', () => {
    mockTenants([])
    mockOverview({ ...overview, tenants_total: 0, tenants_active: 0, tenants_suspended: 0 })

    render(<TenantsList />)

    expect(screen.getByText('No tenants yet')).toBeInTheDocument()
  })
})

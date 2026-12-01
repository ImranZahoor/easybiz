import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { OverviewOut, TenantOut } from '@easybiz/api-client'
import { TenantsList } from './TenantsList'
import { useTenantOverview, useTenants } from './tenants'

// jsdom has no layout, so DataGrid's virtualizer measures everything as 0 — same stub as
// DataGrid.test.tsx: a fixed viewport + row height so the virtual window is small and stable.
let spies: ReturnType<typeof vi.spyOn>[]

beforeEach(() => {
  spies = [
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400),
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800),
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32),
  ]
})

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
  for (const spy of spies) spy.mockRestore()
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

  it('renders All/Active/Suspended tabs with counts from /overview, on the same row as the filter input', () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    const tablist = screen.getByRole('tablist', { name: 'Tenants' })
    expect(tablist).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /All/ })).toHaveTextContent('3')
    expect(screen.getByRole('tab', { name: /Active/ })).toHaveTextContent('2')
    expect(screen.getByRole('tab', { name: /Suspended/ })).toHaveTextContent('1')

    const input = screen.getByPlaceholderText('Filter by name, slug, domain')
    // The filter sits beside the tabs (same flex row), not on a separate full-width row below:
    // the Tabs root (tablist's parent) and the input share the same parent container.
    const tabsRoot = tablist.parentElement
    expect(tabsRoot?.parentElement).toContainElement(input)
    expect(tabsRoot?.parentElement).toBe(input.parentElement)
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

    // Scoped to the table — the tab triggers also contain the literal word "Active"/"Suspended".
    const table = within(screen.getByRole('table'))
    expect(table.getByText('Active')).toBeInTheDocument()
    expect(table.getByText('Suspended')).toBeInTheDocument()
    expect(table.queryByText('Approved')).not.toBeInTheDocument()
    expect(table.queryByText('Rejected')).not.toBeInTheDocument()
  })

  it('the Suspended tab shows only inactive tenants', async () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    await userEvent.click(screen.getByRole('tab', { name: /Suspended/ }))

    expect(screen.getByText('Initech')).toBeInTheDocument()
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument()
    expect(screen.queryByText('Globex Inc')).not.toBeInTheDocument()
  })

  it('typing in the filter narrows rows and combines with the active tab', async () => {
    mockTenants([acme, globex, initech])
    mockOverview(overview)

    render(<TenantsList />)

    // Narrow to the Active tab first (excludes the suspended Initech).
    await userEvent.click(screen.getByRole('tab', { name: /Active/ }))
    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('Globex Inc')).toBeInTheDocument()

    // Then filter by name — combines with the tab rather than replacing it.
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

import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiError, type ModuleCatalogOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ModuleCatalog } from './ModuleCatalog'
import { useInvalidateModuleCatalog, useModuleCatalog, useSyncModules, useUpgradeModules } from './modules'

setupVirtualizerStub()

vi.mock('./modules', async () => {
  const actual = await vi.importActual<typeof import('./modules')>('./modules')
  return {
    ...actual,
    useModuleCatalog: vi.fn(),
    useSyncModules: vi.fn(),
    useUpgradeModules: vi.fn(),
    useInvalidateModuleCatalog: vi.fn(),
  }
})

const TIMESHEETS: ModuleCatalogOut = {
  id: 'timesheets',
  name: 'Timesheets',
  code_version: '1.4.0',
  catalog_version: '1.4.0',
  state: 'installed',
  requires: [],
  optional: ['payroll'],
  provides: [],
  publishes: ['timesheet.submitted'],
  subscribes: [],
  permissions: [{ code: 'timesheets.view', description: 'View timesheets' }],
  tenants_enabled: 3,
  tenants_disabled: 1,
}

const PAYROLL: ModuleCatalogOut = {
  id: 'payroll',
  name: 'Payroll',
  code_version: '2.0.0',
  catalog_version: '1.9.0',
  state: 'upgrade_pending',
  requires: ['timesheets'],
  optional: [],
  provides: [],
  publishes: [],
  subscribes: ['timesheet.submitted'],
  permissions: [],
  tenants_enabled: 2,
  tenants_disabled: 0,
}

const LEGACY_CRM: ModuleCatalogOut = {
  id: 'legacy-crm',
  name: 'Legacy CRM',
  code_version: null,
  catalog_version: null,
  state: 'missing_code',
  requires: [],
  optional: [],
  provides: [],
  publishes: [],
  subscribes: [],
  permissions: [],
  tenants_enabled: 0,
  tenants_disabled: 0,
}

function mockCatalog(data: ModuleCatalogOut[] | undefined, isLoading = false) {
  vi.mocked(useModuleCatalog).mockReturnValue({
    data,
    isLoading,
  } as unknown as ReturnType<typeof useModuleCatalog>)
}

function mockMutations(
  overrides: {
    sync?: ReturnType<typeof vi.fn>
    syncPending?: boolean
    upgrade?: ReturnType<typeof vi.fn>
    upgradePending?: boolean
    invalidate?: ReturnType<typeof vi.fn>
  } = {},
) {
  vi.mocked(useSyncModules).mockReturnValue({
    mutateAsync: overrides.sync ?? vi.fn().mockResolvedValue({ modules: [] }),
    isPending: overrides.syncPending ?? false,
  } as unknown as ReturnType<typeof useSyncModules>)
  vi.mocked(useUpgradeModules).mockReturnValue({
    mutateAsync: overrides.upgrade ?? vi.fn().mockResolvedValue(undefined),
    isPending: overrides.upgradePending ?? false,
  } as unknown as ReturnType<typeof useUpgradeModules>)
  vi.mocked(useInvalidateModuleCatalog).mockReturnValue(
    overrides.invalidate ?? vi.fn().mockResolvedValue(undefined),
  )
}

// ModuleCatalog renders a Radix Toast (for sync failures) and calls useNavigate (on a 401),
// so it needs a ToastProvider + Router ancestor.
function renderModuleCatalog() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <ModuleCatalog />
      </MemoryRouter>
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ModuleCatalog', () => {
  it('renders the PageHeader with no count badge when nothing is upgrade_pending', () => {
    mockCatalog([TIMESHEETS])
    mockMutations()

    renderModuleCatalog()

    expect(screen.getByRole('heading', { name: /Module catalog/ })).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('shows a count badge equal to the number of upgrade_pending rows', () => {
    mockCatalog([TIMESHEETS, PAYROLL])
    mockMutations()

    renderModuleCatalog()

    expect(screen.getByText('1')).toBeInTheDocument()
  })

  it('renders a row per module with name, mono id, code/catalog version, state chip, and tenant count', () => {
    mockCatalog([TIMESHEETS])
    mockMutations()

    renderModuleCatalog()

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('Timesheets')).toBeInTheDocument()
    expect(within(row).getByText('timesheets')).toBeInTheDocument()
    expect(within(row).getAllByText('1.4.0')).toHaveLength(2)
    expect(within(row).getByText('Up to date')).toBeInTheDocument()
    expect(within(row).getByText('3')).toBeInTheDocument()
  })

  it('renders a row with state missing_code and a null code_version without crashing', () => {
    mockCatalog([LEGACY_CRM])
    mockMutations()

    renderModuleCatalog()

    const row = screen.getByTestId('datagrid-row')
    expect(within(row).getByText('Missing code')).toBeInTheDocument()
    expect(within(row).getAllByText('—')).toHaveLength(2)
  })

  it('shows an EmptyState when the catalog is empty', () => {
    mockCatalog([])
    mockMutations()

    renderModuleCatalog()

    expect(screen.getByText('No modules')).toBeInTheDocument()
  })

  it('typing in the search narrows rows by module name or id', async () => {
    mockCatalog([TIMESHEETS, PAYROLL])
    mockMutations()

    renderModuleCatalog()

    await userEvent.type(screen.getByPlaceholderText('Filter by name or id'), 'payroll')

    expect(screen.getByText('Payroll')).toBeInTheDocument()
    expect(screen.queryByText('Timesheets')).not.toBeInTheDocument()
  })

  it('Sync catalog calls SyncModules and invalidates the catalog query', async () => {
    const user = userEvent.setup()
    const syncMock = vi.fn().mockResolvedValue({ modules: ['timesheets', 'payroll'] })
    const invalidateMock = vi.fn().mockResolvedValue(undefined)
    mockCatalog([TIMESHEETS])
    mockMutations({ sync: syncMock, invalidate: invalidateMock })

    renderModuleCatalog()

    await user.click(screen.getByRole('button', { name: 'Sync catalog' }))

    await waitFor(() => expect(syncMock).toHaveBeenCalled())
    expect(invalidateMock).toHaveBeenCalled()
  })

  it('a failed sync surfaces an error toast', async () => {
    const user = userEvent.setup()
    const syncMock = vi
      .fn()
      .mockRejectedValue(new ApiError({ status: 500, code: 'internal', detail: 'sync failed' }))
    mockCatalog([TIMESHEETS])
    mockMutations({ sync: syncMock })

    renderModuleCatalog()

    await user.click(screen.getByRole('button', { name: 'Sync catalog' }))

    await waitFor(() => expect(screen.getByText("Couldn't sync module catalog")).toBeInTheDocument())
    expect(screen.getByText('sync failed')).toBeInTheDocument()
  })

  it('clicking a row opens a detail panel with permissions, requires/optional, publishes/subscribes, and tenant counts', async () => {
    const user = userEvent.setup()
    mockCatalog([TIMESHEETS, PAYROLL])
    mockMutations()

    renderModuleCatalog()

    await user.click(screen.getByText('Timesheets'))

    const panel = screen.getByRole('dialog')
    expect(within(panel).getByText('timesheets.view')).toBeInTheDocument()
    expect(within(panel).getByText('View timesheets')).toBeInTheDocument()
    expect(within(panel).getByText('payroll')).toBeInTheDocument()
    expect(within(panel).getByText('timesheet.submitted')).toBeInTheDocument()
    expect(within(panel).getByText('3 enabled · 1 disabled')).toBeInTheDocument()
  })

  describe('Upgrade all tenants', () => {
    it('opens a typed-confirm panel with the primary disabled until UPGRADE is typed', async () => {
      mockCatalog([TIMESHEETS])
      mockMutations()

      renderModuleCatalog()

      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants…' }))

      expect(screen.getByText("This can't be undone")).toBeInTheDocument()
      const confirmButton = screen.getByRole('button', { name: 'Upgrade all tenants' })
      expect(confirmButton).toBeDisabled()

      const input = screen.getByLabelText('Type UPGRADE to confirm')
      await userEvent.type(input, 'nope')
      expect(confirmButton).toBeDisabled()

      await userEvent.clear(input)
      await userEvent.type(input, 'UPGRADE')
      expect(confirmButton).toBeEnabled()
    })

    it('clicking the disabled primary with a non-matching value does NOT call UpgradeModules', async () => {
      const upgradeMock = vi.fn().mockResolvedValue(undefined)
      mockCatalog([TIMESHEETS])
      mockMutations({ upgrade: upgradeMock })

      renderModuleCatalog()

      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants…' }))
      await userEvent.type(screen.getByLabelText('Type UPGRADE to confirm'), 'nope')
      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants' }))

      expect(upgradeMock).not.toHaveBeenCalled()
    })

    it('Ctrl/Cmd+Enter with a non-matching value does NOT call UpgradeModules (A2 bypass regression)', async () => {
      const upgradeMock = vi.fn().mockResolvedValue(undefined)
      mockCatalog([TIMESHEETS])
      mockMutations({ upgrade: upgradeMock })

      renderModuleCatalog()

      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants…' }))
      const input = screen.getByLabelText('Type UPGRADE to confirm')
      await userEvent.type(input, 'nope')
      input.focus()
      await userEvent.keyboard('{Control>}{Enter}{/Control}')

      expect(upgradeMock).not.toHaveBeenCalled()
    })

    it('typing UPGRADE then confirming calls UpgradeModules, closes the panel, invalidates, and shows a success toast', async () => {
      const upgradeMock = vi.fn().mockResolvedValue(undefined)
      const invalidateMock = vi.fn().mockResolvedValue(undefined)
      mockCatalog([TIMESHEETS])
      mockMutations({ upgrade: upgradeMock, invalidate: invalidateMock })

      renderModuleCatalog()

      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants…' }))
      await userEvent.type(screen.getByLabelText('Type UPGRADE to confirm'), 'UPGRADE')
      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants' }))

      expect(upgradeMock).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.queryByText("This can't be undone")).not.toBeInTheDocument())
      expect(invalidateMock).toHaveBeenCalled()
      await waitFor(() => expect(screen.getByText('All tenants upgraded')).toBeInTheDocument())
    })

    it('a failed upgrade shows an error toast, leaves the panel open, and un-loads the button', async () => {
      const upgradeMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 500, code: 'internal', detail: 'upgrade failed' }))
      mockCatalog([TIMESHEETS])
      mockMutations({ upgrade: upgradeMock })

      renderModuleCatalog()

      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants…' }))
      await userEvent.type(screen.getByLabelText('Type UPGRADE to confirm'), 'UPGRADE')
      await userEvent.click(screen.getByRole('button', { name: 'Upgrade all tenants' }))

      await waitFor(() => expect(screen.getByText("Couldn't upgrade tenants")).toBeInTheDocument())
      expect(screen.getByText('upgrade failed')).toBeInTheDocument()
      expect(screen.getByText("This can't be undone")).toBeInTheDocument()
      const confirmButton = screen.getByRole('button', { name: 'Upgrade all tenants' })
      expect(confirmButton).not.toHaveAttribute('aria-busy')
      expect(confirmButton).toBeEnabled()
    })
  })
})

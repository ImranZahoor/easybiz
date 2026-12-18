import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type ModuleOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Modules } from './Modules'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useDisableModule, useEnableModule, useModules, useRemoveModuleData } from './moduleCatalog'

const navigateMock = vi.fn()

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./moduleCatalog', async () => {
  const actual = await vi.importActual<typeof import('./moduleCatalog')>('./moduleCatalog')
  return {
    ...actual,
    useModules: vi.fn(),
    useEnableModule: vi.fn(),
    useDisableModule: vi.fn(),
    useRemoveModuleData: vi.fn(),
  }
})

const timesheets: ModuleOut = {
  id: 'timesheets',
  name: 'Timesheets',
  version: '1.2.0',
  status: 'enabled',
  requires: [],
  optional: [],
  blocked_by: [],
}

const hr: ModuleOut = {
  id: 'hr',
  name: 'HR',
  version: '0.4.0',
  status: 'disabled',
  requires: [],
  optional: [],
  blocked_by: [],
}

const payroll: ModuleOut = {
  id: 'payroll',
  name: 'Payroll',
  version: '0.1.0',
  status: 'available',
  requires: ['hr'],
  optional: [],
  blocked_by: ['hr'],
}

const expenses: ModuleOut = {
  id: 'expenses',
  name: 'Expenses',
  version: '2.0.0',
  status: 'enabled',
  requires: [],
  optional: [],
  blocked_by: ['payroll'],
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockModules(modules: ModuleOut[]) {
  vi.mocked(useModules).mockReturnValue({
    data: modules,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useModules>)
}

function mockEnable(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useEnableModule).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useEnableModule>)
  return mutateAsync
}

function mockDisable(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useDisableModule).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useDisableModule>)
  return mutateAsync
}

function mockRemoveData(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRemoveModuleData).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useRemoveModuleData>)
  return mutateAsync
}

// Modules renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderModules() {
  return render(
    <ToastProvider>
      <Modules />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Modules', () => {
  it('renders each module with its status', () => {
    mockAuth()
    mockModules([timesheets, hr, payroll])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.getByText('Timesheets')).toBeInTheDocument()
    expect(screen.getByText('Enabled')).toBeInTheDocument()
    expect(screen.getByText('HR')).toBeInTheDocument()
    expect(screen.getByText('Disabled')).toBeInTheDocument()
    expect(screen.getByText('Payroll')).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
  })

  it('exposes sortable Module/Status headers and reorders rows by name on click', async () => {
    mockAuth()
    // Insertion order is Timesheets, HR, Payroll; an ascending name sort must reorder them.
    mockModules([timesheets, hr, payroll])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.getByRole('button', { name: 'Status' })).toBeInTheDocument()
    const nameHeader = screen.getByRole('button', { name: 'Module' })

    // Ascending by name → "HR" < "Payroll" < "Timesheets".
    await userEvent.click(nameHeader)
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByText('HR')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Payroll')).toBeInTheDocument()
    expect(within(rows[2]!).getByText('Timesheets')).toBeInTheDocument()
  })

  it('narrows rows via the filter input (module name)', async () => {
    mockAuth()
    mockModules([timesheets, hr, payroll])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.type(screen.getByPlaceholderText('Filter by module'), 'payroll')

    expect(screen.getByText('Payroll')).toBeInTheDocument()
    expect(screen.queryByText('Timesheets')).not.toBeInTheDocument()
    expect(screen.queryByText('HR')).not.toBeInTheDocument()
  })

  it('narrows rows via the Status column filter', async () => {
    mockAuth()
    mockModules([timesheets, hr, payroll])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('option', { name: 'Available' }))

    expect(screen.getByText('Payroll')).toBeInTheDocument()
    expect(screen.queryByText('Timesheets')).not.toBeInTheDocument()
    expect(screen.queryByText('HR')).not.toBeInTheDocument()
  })

  it('calls the enable mutation for a disabled module', async () => {
    mockAuth()
    mockModules([hr])
    const enableMutateAsync = mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Enable' }))

    await waitFor(() => expect(enableMutateAsync).toHaveBeenCalledWith({ moduleId: 'hr' }))
  })

  it('calls the disable mutation for an enabled, unblocked module', async () => {
    mockAuth()
    mockModules([timesheets])
    mockEnable()
    const disableMutateAsync = mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Disable' }))

    await waitFor(() => expect(disableMutateAsync).toHaveBeenCalledWith({ moduleId: 'timesheets' }))
  })

  it('shows the blocked_by reason and disables Enable when a module needs a dependency', () => {
    mockAuth()
    mockModules([payroll])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.getByText('needs hr')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enable' })).toBeDisabled()
  })

  it('shows the blocked_by reason and disables Disable when a dependent is enabled', () => {
    mockAuth()
    mockModules([expenses])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.getByText('payroll depends on this')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disable' })).toBeDisabled()
  })

  it('renders a plural "X, Y depend on this" reason when blocked by multiple dependents', () => {
    mockAuth()
    mockModules([{ ...expenses, blocked_by: ['payroll', 'hr'] }])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.getByText('payroll, hr depend on this')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disable' })).toBeDisabled()
  })

  it('requires confirming the Remove data dialog before calling RemoveData', async () => {
    mockAuth()
    mockModules([hr])
    mockEnable()
    mockDisable()
    const removeDataMutateAsync = mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Remove data' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(removeDataMutateAsync).not.toHaveBeenCalled()

    // The docked panel is non-modal, so the opener stays in the tree — scope to the
    // dialog to target its own confirm button.
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Remove data/ }))

    await waitFor(() =>
      expect(removeDataMutateAsync).toHaveBeenCalledWith({
        moduleId: 'hr',
        params: { confirm: true },
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('hides Enable/Disable/Remove data controls for a user without core.module.manage', () => {
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })
    mockModules([timesheets, hr])
    mockEnable()
    mockDisable()
    mockRemoveData()

    renderModules()

    expect(screen.queryByRole('button', { name: 'Enable' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove data' })).not.toBeInTheDocument()
  })

  it('shows a failure toast (and does not crash) when enable rejects with a 500', async () => {
    mockAuth()
    mockModules([hr])
    const enableMutateAsync = mockEnable(
      vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' })),
    )
    mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Enable' }))

    await waitFor(() => expect(enableMutateAsync).toHaveBeenCalledWith({ moduleId: 'hr' }))
    await waitFor(() => expect(screen.getByText("Couldn't enable module")).toBeInTheDocument())
  })

  it('navigates to /login when enable rejects with a 401', async () => {
    mockAuth()
    mockModules([hr])
    const enableMutateAsync = mockEnable(
      vi.fn().mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' })),
    )
    mockDisable()
    mockRemoveData()

    renderModules()

    await userEvent.click(screen.getByRole('button', { name: 'Enable' }))

    await waitFor(() => expect(enableMutateAsync).toHaveBeenCalledWith({ moduleId: 'hr' }))
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
  })
})

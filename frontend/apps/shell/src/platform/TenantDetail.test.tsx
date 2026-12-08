import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiError, type TenantOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { TenantDetail } from './TenantDetail'
import {
  useAddDomain,
  useDeleteTenant,
  useDisableModule,
  useEnableModule,
  useInvalidateTenantsList,
  useRemoveDomain,
  useRemoveModuleData,
  useRenameTenant,
  useResumeTenant,
  useSuspendTenant,
  useTenant,
} from './tenants'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./tenants', async () => {
  const actual = await vi.importActual<typeof import('./tenants')>('./tenants')
  return {
    ...actual,
    useTenant: vi.fn(),
    useRenameTenant: vi.fn(),
    useSuspendTenant: vi.fn(),
    useResumeTenant: vi.fn(),
    useAddDomain: vi.fn(),
    useRemoveDomain: vi.fn(),
    useEnableModule: vi.fn(),
    useDisableModule: vi.fn(),
    useDeleteTenant: vi.fn(),
    useRemoveModuleData: vi.fn(),
    useInvalidateTenantsList: vi.fn(),
  }
})

const acme: TenantOut = {
  slug: 'acme',
  name: 'Acme Corp',
  schema_name: 'tenant_acme',
  is_active: true,
  created_at: '2026-09-02T00:00:00Z',
  domains: [
    { domain: 'acme.easybiz.com', is_primary: true },
    { domain: 'extra.easybiz.com', is_primary: false },
  ],
  modules: [
    { module: 'timesheets', status: 'enabled', installed_version: '1.2.0' },
    { module: 'payroll', status: 'available' },
  ],
  member_count: 10,
}

const acmeWithDisabledModule: TenantOut = {
  ...acme,
  modules: [...acme.modules, { module: 'inventory', status: 'disabled', installed_version: '2.0.0' }],
}

const refetchMock = vi.fn()

function mockTenant(tenant: TenantOut, isLoading = false) {
  vi.mocked(useTenant).mockReturnValue({
    data: isLoading ? undefined : tenant,
    isLoading,
    refetch: refetchMock,
  } as unknown as ReturnType<typeof useTenant>)
}

function mockMutations(overrides: {
  rename?: ReturnType<typeof vi.fn>
  suspend?: ReturnType<typeof vi.fn>
  resume?: ReturnType<typeof vi.fn>
  addDomain?: ReturnType<typeof vi.fn>
  removeDomain?: ReturnType<typeof vi.fn>
  enableModule?: ReturnType<typeof vi.fn>
  disableModule?: ReturnType<typeof vi.fn>
  deleteTenant?: ReturnType<typeof vi.fn>
  removeModuleData?: ReturnType<typeof vi.fn>
  invalidateTenantsList?: ReturnType<typeof vi.fn>
  deleteTenantPending?: boolean
} = {}) {
  vi.mocked(useRenameTenant).mockReturnValue({
    mutateAsync: overrides.rename ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useRenameTenant>)
  vi.mocked(useSuspendTenant).mockReturnValue({
    mutateAsync: overrides.suspend ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useSuspendTenant>)
  vi.mocked(useResumeTenant).mockReturnValue({
    mutateAsync: overrides.resume ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useResumeTenant>)
  vi.mocked(useAddDomain).mockReturnValue({
    mutateAsync: overrides.addDomain ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useAddDomain>)
  vi.mocked(useRemoveDomain).mockReturnValue({
    mutateAsync: overrides.removeDomain ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useRemoveDomain>)
  vi.mocked(useEnableModule).mockReturnValue({
    mutateAsync: overrides.enableModule ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useEnableModule>)
  vi.mocked(useDisableModule).mockReturnValue({
    mutateAsync: overrides.disableModule ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useDisableModule>)
  vi.mocked(useDeleteTenant).mockReturnValue({
    mutateAsync: overrides.deleteTenant ?? vi.fn().mockResolvedValue(undefined),
    isPending: overrides.deleteTenantPending ?? false,
  } as unknown as ReturnType<typeof useDeleteTenant>)
  vi.mocked(useRemoveModuleData).mockReturnValue({
    mutateAsync: overrides.removeModuleData ?? vi.fn().mockResolvedValue(undefined),
    isPending: false,
  } as unknown as ReturnType<typeof useRemoveModuleData>)
  vi.mocked(useInvalidateTenantsList).mockReturnValue(overrides.invalidateTenantsList ?? vi.fn().mockResolvedValue(undefined))
}

// TenantDetail renders a Radix Toast (for mutation failures), which needs a ToastProvider ancestor.
function renderAtAcme() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/tenants/acme']}>
        <Routes>
          <Route path="/tenants/:slug" element={<TenantDetail />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('TenantDetail', () => {
  it('renders the breadcrumb, name, Active status chip, subline, and Rename/Suspend buttons', () => {
    mockTenant(acme)
    mockMutations()

    renderAtAcme()

    const tenantsCrumb = screen.getByRole('link', { name: 'Tenants' })
    expect(tenantsCrumb).toHaveAttribute('href', '/tenants')
    expect(screen.getByRole('heading', { name: 'Acme Corp' })).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('acme · created 02 Sep 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('shows a loading spinner while the tenant is loading', () => {
    mockTenant(acme, true)
    mockMutations()

    renderAtAcme()

    expect(screen.getByRole('status', { name: 'Loading tenant' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acme Corp' })).not.toBeInTheDocument()
  })

  it('Rename opens a dialog, submits the new name, and refetches on success', async () => {
    const renameMock = vi.fn().mockResolvedValue(undefined)
    mockTenant(acme)
    mockMutations({ rename: renameMock })

    renderAtAcme()

    await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
    const nameInput = screen.getByLabelText('Name')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Acme Holdings')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(renameMock).toHaveBeenCalledWith({ slug: 'acme', data: { name: 'Acme Holdings' } })
    expect(refetchMock).toHaveBeenCalled()
  })

  it('Suspend calls SuspendTenant and refetches', async () => {
    const suspendMock = vi.fn().mockResolvedValue(undefined)
    mockTenant(acme)
    mockMutations({ suspend: suspendMock })

    renderAtAcme()

    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }))

    expect(suspendMock).toHaveBeenCalledWith({ slug: 'acme' })
    expect(refetchMock).toHaveBeenCalled()
  })

  it('shows Resume and calls ResumeTenant for a suspended tenant', async () => {
    const resumeMock = vi.fn().mockResolvedValue(undefined)
    mockTenant({ ...acme, is_active: false })
    mockMutations({ resume: resumeMock })

    renderAtAcme()

    expect(screen.getByText('Suspended')).toBeInTheDocument()
    const resumeButton = screen.getByRole('button', { name: 'Resume' })
    await userEvent.click(resumeButton)

    expect(resumeMock).toHaveBeenCalledWith({ slug: 'acme' })
    expect(refetchMock).toHaveBeenCalled()
  })

  it('shows a failure toast when Suspend rejects with a 500', async () => {
    const suspendMock = vi.fn().mockRejectedValue(new ApiError({ status: 500, code: 'error', detail: 'boom' }))
    mockTenant(acme)
    mockMutations({ suspend: suspendMock })

    renderAtAcme()

    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }))

    await waitFor(() => expect(screen.getByText("Couldn't suspend tenant")).toBeInTheDocument())
    expect(screen.getByText('boom')).toBeInTheDocument()
  })

  it('navigates to /login when Rename rejects with a 401', async () => {
    const renameMock = vi
      .fn()
      .mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' }))
    mockTenant(acme)
    mockMutations({ rename: renameMock })

    renderAtAcme()

    await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
  })

  describe('Domains', () => {
    it('lists each domain, showing a Primary chip and no Remove for the primary domain', () => {
      mockTenant(acme)
      mockMutations()

      renderAtAcme()

      expect(screen.getByText('acme.easybiz.com')).toBeInTheDocument()
      expect(screen.getByText('extra.easybiz.com')).toBeInTheDocument()
      expect(screen.getByText('Primary')).toBeInTheDocument()
      expect(screen.getByText("Can't be removed")).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove…' })).toBeInTheDocument()
    })

    it('removing a non-primary domain calls RemoveTenantDomain and refetches', async () => {
      const removeDomainMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acme)
      mockMutations({ removeDomain: removeDomainMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Remove…' }))

      expect(removeDomainMock).toHaveBeenCalledWith({ slug: 'acme', domain: 'extra.easybiz.com' })
      await waitFor(() => expect(refetchMock).toHaveBeenCalled())
    })

    it('Add domain opens a form, submits, and calls AddTenantDomain', async () => {
      const addDomainMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acme)
      mockMutations({ addDomain: addDomainMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Add domain' }))
      const domainInput = screen.getByLabelText('Domain')
      await userEvent.type(domainInput, 'new.easybiz.com')
      await userEvent.click(screen.getByRole('button', { name: 'Add' }))

      expect(addDomainMock).toHaveBeenCalledWith({
        slug: 'acme',
        data: { domain: 'new.easybiz.com', is_primary: undefined },
      })
      await waitFor(() => expect(refetchMock).toHaveBeenCalled())
    })

    it('Add domain with "Set as primary" checked sends is_primary: true', async () => {
      const addDomainMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acme)
      mockMutations({ addDomain: addDomainMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Add domain' }))
      await userEvent.type(screen.getByLabelText('Domain'), 'new.easybiz.com')
      await userEvent.click(screen.getByRole('checkbox', { name: 'Set as primary' }))
      await userEvent.click(screen.getByRole('button', { name: 'Add' }))

      expect(addDomainMock).toHaveBeenCalledWith({
        slug: 'acme',
        data: { domain: 'new.easybiz.com', is_primary: true },
      })
    })
  })

  describe('Modules', () => {
    it('lists each module with name, version, status chip, and Enable/Disable', () => {
      mockTenant(acme)
      mockMutations()

      renderAtAcme()

      expect(screen.getByText('timesheets')).toBeInTheDocument()
      expect(screen.getByText('v1.2.0')).toBeInTheDocument()
      expect(screen.getByText('Enabled')).toBeInTheDocument()
      expect(screen.getByText('payroll')).toBeInTheDocument()
      expect(screen.getByText('Available')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Disable' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Enable' })).toBeInTheDocument()
    })

    it('Enable calls EnableTenantModule and refetches', async () => {
      const enableMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acme)
      mockMutations({ enableModule: enableMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Enable' }))

      expect(enableMock).toHaveBeenCalledWith({ slug: 'acme', moduleId: 'payroll' })
      await waitFor(() => expect(refetchMock).toHaveBeenCalled())
    })

    it('a Disable that 409s on a dependency surfaces the envelope detail and keeps the row', async () => {
      const disableMock = vi.fn().mockRejectedValue(
        new ApiError({ status: 409, code: 'module.dependency', detail: 'Payroll depends on it' }),
      )
      mockTenant(acme)
      mockMutations({ disableModule: disableMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Disable' }))

      await waitFor(() => expect(screen.getByText("Couldn't disable module")).toBeInTheDocument())
      expect(screen.getByText('Payroll depends on it')).toBeInTheDocument()
      // The row stays — "timesheets" (and its Disable control) are still rendered.
      expect(screen.getByText('timesheets')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Disable' })).toBeInTheDocument()
    })

    it('navigates to /login when Enable rejects with a 401', async () => {
      const enableMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' }))
      mockTenant(acme)
      mockMutations({ enableModule: enableMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Enable' }))

      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login'))
    })

    it('a disabled module offers "Remove data…", gated on typing the module name', async () => {
      const removeModuleDataMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acmeWithDisabledModule)
      mockMutations({ removeModuleData: removeModuleDataMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Remove data…' }))

      const confirmButton = screen.getByRole('button', { name: 'Remove data' })
      expect(confirmButton).toBeDisabled()

      const input = screen.getByLabelText('Type inventory to confirm')
      await userEvent.type(input, 'inventory')
      expect(confirmButton).toBeEnabled()

      await userEvent.click(confirmButton)

      expect(removeModuleDataMock).toHaveBeenCalledWith({
        slug: 'acme',
        moduleId: 'inventory',
        params: { confirm: true },
      })
      await waitFor(() => expect(refetchMock).toHaveBeenCalled())
    })

    it('Ctrl+Enter with an empty input does NOT remove module data (confirm gate holds)', async () => {
      const removeModuleDataMock = vi.fn().mockResolvedValue(undefined)
      mockTenant(acmeWithDisabledModule)
      mockMutations({ removeModuleData: removeModuleDataMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Remove data…' }))
      const input = screen.getByLabelText('Type inventory to confirm')
      input.focus()
      await userEvent.keyboard('{Control>}{Enter}{/Control}')

      expect(removeModuleDataMock).not.toHaveBeenCalled()
    })
  })

  describe('Delete tenant', () => {
    it('shows a warn panel and disables Delete tenant… while the tenant is Active, with a suspend-first hint', () => {
      mockTenant(acme)
      mockMutations()

      renderAtAcme()

      expect(screen.getByText('Removes the tenant, its users and all data.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Delete tenant…' })).toBeDisabled()
      expect(screen.getByText('Suspend the tenant first')).toBeInTheDocument()
    })

    it('enables Delete tenant… once the tenant is Suspended', () => {
      mockTenant({ ...acme, is_active: false })
      mockMutations()

      renderAtAcme()

      expect(screen.getByRole('button', { name: 'Delete tenant…' })).toBeEnabled()
      expect(screen.queryByText('Suspend the tenant first')).not.toBeInTheDocument()
    })

    it('opens a typed-confirm panel showing the users/modules/domains that are deleted', async () => {
      mockTenant({ ...acme, is_active: false })
      mockMutations()

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Delete tenant…' }))

      expect(screen.getByText('10 users, 2 modules and 2 domains are deleted.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Delete tenant' })).toBeDisabled()
    })

    it('enables Delete tenant only once the typed value matches the slug, then calls DeleteTenant and navigates to /tenants', async () => {
      const deleteTenantMock = vi.fn().mockResolvedValue(undefined)
      const invalidateTenantsListMock = vi.fn().mockResolvedValue(undefined)
      mockTenant({ ...acme, is_active: false })
      mockMutations({ deleteTenant: deleteTenantMock, invalidateTenantsList: invalidateTenantsListMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Delete tenant…' }))
      const confirmButton = screen.getByRole('button', { name: 'Delete tenant' })
      const input = screen.getByLabelText('Type acme to confirm')

      await userEvent.type(input, 'wrong')
      expect(confirmButton).toBeDisabled()

      await userEvent.clear(input)
      await userEvent.type(input, 'acme')
      expect(confirmButton).toBeEnabled()

      await userEvent.click(confirmButton)

      expect(deleteTenantMock).toHaveBeenCalledWith({ slug: 'acme', params: { confirm_slug: 'acme' } })
      await waitFor(() => expect(invalidateTenantsListMock).toHaveBeenCalled())
      await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/tenants'))
    })

    it('a Delete that 409s (still active server-side) surfaces the envelope detail and keeps the panel open', async () => {
      const deleteTenantMock = vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 409, code: 'tenant.active', detail: 'Tenant is still active' }))
      mockTenant({ ...acme, is_active: false })
      mockMutations({ deleteTenant: deleteTenantMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Delete tenant…' }))
      await userEvent.type(screen.getByLabelText('Type acme to confirm'), 'acme')
      await userEvent.click(screen.getByRole('button', { name: 'Delete tenant' }))

      await waitFor(() => expect(screen.getByText("Couldn't delete tenant")).toBeInTheDocument())
      expect(screen.getByText('Tenant is still active')).toBeInTheDocument()
      expect(navigateMock).not.toHaveBeenCalledWith('/tenants')
    })

    it('Ctrl+Enter with an empty input does NOT delete the tenant (confirm gate holds)', async () => {
      const deleteTenantMock = vi.fn().mockResolvedValue(undefined)
      mockTenant({ ...acme, is_active: false })
      mockMutations({ deleteTenant: deleteTenantMock })

      renderAtAcme()

      await userEvent.click(screen.getByRole('button', { name: 'Delete tenant…' }))
      const input = screen.getByLabelText('Type acme to confirm')
      input.focus()
      await userEvent.keyboard('{Control>}{Enter}{/Control}')

      expect(deleteTenantMock).not.toHaveBeenCalled()
      expect(navigateMock).not.toHaveBeenCalledWith('/tenants')
    })
  })
})

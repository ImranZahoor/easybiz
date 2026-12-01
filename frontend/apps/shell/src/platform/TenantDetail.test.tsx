import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { TenantOut } from '@easybiz/api-client'
import { TenantDetail } from './TenantDetail'
import { useRenameTenant, useResumeTenant, useSuspendTenant, useTenant } from './tenants'

vi.mock('./tenants', async () => {
  const actual = await vi.importActual<typeof import('./tenants')>('./tenants')
  return {
    ...actual,
    useTenant: vi.fn(),
    useRenameTenant: vi.fn(),
    useSuspendTenant: vi.fn(),
    useResumeTenant: vi.fn(),
  }
})

const acme: TenantOut = {
  slug: 'acme',
  name: 'Acme Corp',
  schema_name: 'tenant_acme',
  is_active: true,
  created_at: '2026-09-02T00:00:00Z',
  domains: [{ domain: 'acme.easybiz.com', is_primary: true }],
  modules: [{ module: 'timesheets', status: 'enabled' }],
  member_count: 10,
}

const refetchMock = vi.fn()

function mockTenant(tenant: TenantOut, isLoading = false) {
  vi.mocked(useTenant).mockReturnValue({
    data: isLoading ? undefined : tenant,
    isLoading,
    refetch: refetchMock,
  } as unknown as ReturnType<typeof useTenant>)
}

function mockMutations(overrides: { rename?: ReturnType<typeof vi.fn>; suspend?: ReturnType<typeof vi.fn>; resume?: ReturnType<typeof vi.fn> } = {}) {
  vi.mocked(useRenameTenant).mockReturnValue({
    mutateAsync: overrides.rename ?? vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useRenameTenant>)
  vi.mocked(useSuspendTenant).mockReturnValue({
    mutateAsync: overrides.suspend ?? vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useSuspendTenant>)
  vi.mocked(useResumeTenant).mockReturnValue({
    mutateAsync: overrides.resume ?? vi.fn(),
    isPending: false,
  } as unknown as ReturnType<typeof useResumeTenant>)
}

function renderAtAcme() {
  return render(
    <MemoryRouter initialEntries={['/tenants/acme']}>
      <Routes>
        <Route path="/tenants/:slug" element={<TenantDetail />} />
      </Routes>
    </MemoryRouter>,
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

    expect(screen.getByText('Tenants / acme')).toBeInTheDocument()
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
})

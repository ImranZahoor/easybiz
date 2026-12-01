import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ModuleCatalogOut } from '@easybiz/api-client'
import { CreateTenant } from './CreateTenant'
import { useModuleCatalog } from './tenants'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('./tenants', async () => {
  const actual = await vi.importActual<typeof import('./tenants')>('./tenants')
  return { ...actual, useModuleCatalog: vi.fn() }
})

const CATALOG: ModuleCatalogOut[] = [
  {
    id: 'timesheets',
    name: 'Timesheets',
    state: 'available',
    requires: [],
    optional: [],
    provides: [],
    publishes: [],
    subscribes: [],
    permissions: [],
    tenants_enabled: 0,
    tenants_disabled: 0,
  },
  {
    id: 'payroll',
    name: 'Payroll',
    state: 'available',
    requires: ['timesheets'],
    optional: [],
    provides: [],
    publishes: [],
    subscribes: [],
    permissions: [],
    tenants_enabled: 0,
    tenants_disabled: 0,
  },
]

function mockCatalog(data: ModuleCatalogOut[] | undefined, isLoading = false) {
  vi.mocked(useModuleCatalog).mockReturnValue({
    data,
    isLoading,
  } as unknown as ReturnType<typeof useModuleCatalog>)
}

beforeEach(() => {
  mockCatalog(CATALOG)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderWizard() {
  return render(
    <MemoryRouter>
      <CreateTenant />
    </MemoryRouter>,
  )
}

/** Fills Details with a valid name/slug/owner-email and returns the Next button. */
async function fillValidDetails(user: ReturnType<typeof userEvent.setup>, slug = 'globex') {
  await user.type(screen.getByLabelText('Company name'), 'Globex Corp')
  await user.type(screen.getByLabelText('Slug'), slug)
  await user.type(screen.getByLabelText('Owner email'), 'owner@globex.test')
}

/** Drives Details -> Domain -> Modules, leaving the wizard on the Modules step. */
async function goToModules(user: ReturnType<typeof userEvent.setup>, slug = 'globex') {
  await fillValidDetails(user, slug)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
}

describe('CreateTenant', () => {
  it('renders the Details step with the Stepper showing all 4 steps', () => {
    renderWizard()

    expect(screen.getByLabelText('Company name')).toBeInTheDocument()
    expect(screen.getByLabelText('Slug')).toBeInTheDocument()
    expect(screen.getByLabelText('Owner email')).toBeInTheDocument()
    for (const label of ['Details', 'Domain', 'Modules', 'Review']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('disables Next until name, a valid slug, and owner email are all present', async () => {
    const user = userEvent.setup()
    renderWizard()

    const next = screen.getByRole('button', { name: 'Next' })
    expect(next).toBeDisabled()

    await user.type(screen.getByLabelText('Company name'), 'Globex Corp')
    expect(next).toBeDisabled()

    await user.type(screen.getByLabelText('Slug'), 'Globex')
    expect(screen.getByText(/lowercase letters/i)).toBeInTheDocument()
    expect(next).toBeDisabled()

    await user.clear(screen.getByLabelText('Slug'))
    await user.type(screen.getByLabelText('Slug'), 'globex')
    expect(next).toBeDisabled()

    await user.type(screen.getByLabelText('Owner email'), 'owner@globex.test')
    expect(next).toBeEnabled()
  })

  it('advances to Domain on Next and prefills the domain from the slug', async () => {
    const user = userEvent.setup()
    renderWizard()

    await fillValidDetails(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByLabelText('Domain')).toHaveValue('globex.easybiz.com')
  })

  it('Back returns to Details with the entered values intact', async () => {
    const user = userEvent.setup()
    renderWizard()

    await fillValidDetails(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByLabelText('Company name')).toHaveValue('Globex Corp')
    expect(screen.getByLabelText('Slug')).toHaveValue('globex')
    expect(screen.getByLabelText('Owner email')).toHaveValue('owner@globex.test')
  })

  it('Cancel navigates to /tenants', async () => {
    const user = userEvent.setup()
    renderWizard()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(navigateMock).toHaveBeenCalledWith('/tenants')
  })

  it('lists the catalog modules with checkboxes on the Modules step', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)

    expect(screen.getByRole('checkbox', { name: 'Timesheets' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Payroll' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Timesheets' })).not.toBeChecked()
  })

  it('shows a spinner while the module catalog is loading', async () => {
    const user = userEvent.setup()
    mockCatalog(undefined, true)
    renderWizard()

    await goToModules(user)

    expect(screen.getByRole('status', { name: 'Loading modules' })).toBeInTheDocument()
  })

  it('shows an empty note when the module catalog is empty', async () => {
    const user = userEvent.setup()
    mockCatalog([])
    renderWizard()

    await goToModules(user)

    expect(screen.getByText('No modules available')).toBeInTheDocument()
  })

  it('Next on Modules is always enabled, even with no modules selected', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)

    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
  })

  it('checking a module adds it to the selection and it appears on Review', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)
    await user.click(screen.getByRole('checkbox', { name: 'Timesheets' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Timesheets')).toBeInTheDocument()
    expect(screen.queryByText('Payroll')).not.toBeInTheDocument()
  })

  it('Review shows the collected name, slug, owner email, domain and "None" when no modules are selected', async () => {
    const user = userEvent.setup()
    renderWizard()

    await fillValidDetails(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    // A domain distinct from "{slug}.easybiz.com" so the Slug and Domain rows don't collide in assertions.
    await user.clear(screen.getByLabelText('Domain'))
    await user.type(screen.getByLabelText('Domain'), 'custom.example.com')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByText('Globex Corp')).toBeInTheDocument()
    expect(screen.getByText('globex.easybiz.com')).toBeInTheDocument()
    expect(screen.getByText('owner@globex.test')).toBeInTheDocument()
    expect(screen.getByText('custom.example.com')).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
  })

  it('the "Create tenant" button is present on Review', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByRole('button', { name: 'Create tenant' })).toBeInTheDocument()
  })

  it('Back from Review returns to Modules with the selection intact', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)
    await user.click(screen.getByRole('checkbox', { name: 'Timesheets' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByRole('checkbox', { name: 'Timesheets' })).toBeChecked()
  })

  it('Back all the way through preserves Details and Domain', async () => {
    const user = userEvent.setup()
    renderWizard()

    await goToModules(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByLabelText('Domain')).toHaveValue('globex.easybiz.com')

    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByLabelText('Company name')).toHaveValue('Globex Corp')
    expect(screen.getByLabelText('Slug')).toHaveValue('globex')
    expect(screen.getByLabelText('Owner email')).toHaveValue('owner@globex.test')
  })
})

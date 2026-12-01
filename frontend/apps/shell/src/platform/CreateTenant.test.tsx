import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CreateTenant } from './CreateTenant'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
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
})

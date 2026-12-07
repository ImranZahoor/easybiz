import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type MeOut, type PermissionGroupOut } from '@easybiz/api-client'
import { ToastProvider, useTheme } from '@easybiz/ui'
import { useEasybizCoreApiAuthChangePassword } from '@easybiz/api-client'
import { AccountProfile } from './AccountProfile'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { usePermissionCatalog } from '../roles/roleAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('../roles/roleAdmin', async () => {
  const actual = await vi.importActual<typeof import('../roles/roleAdmin')>('../roles/roleAdmin')
  return { ...actual, usePermissionCatalog: vi.fn() }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizCoreApiAuthChangePassword: vi.fn() }
})

vi.mock('@easybiz/ui', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/ui')>('@easybiz/ui')
  return { ...actual, useTheme: vi.fn() }
})

const setPreferenceMock = vi.fn()

const catalog: PermissionGroupOut[] = [
  {
    module: 'timesheets',
    permissions: [
      { code: 'timesheets.entry.approve', description: 'Approve or reject entries' },
      { code: 'timesheets.entry.manage', description: 'Manage every entry' },
    ],
  },
]

const grantedCodes = new Set(['timesheets.entry.approve'])

function buildMe(overrides: Partial<MeOut> = {}): MeOut {
  return {
    id: 'user-1',
    email: 'sam@acme.test',
    name: 'Sam Rivera',
    roles: ['approver', 'employee'],
    approval_limit: 8,
    permissions: Array.from(grantedCodes),
    menu: [
      { module: 'home', label: 'Home', route: '/' },
      { module: 'timesheets', label: 'My time', route: '/my-time' },
    ],
    ...overrides,
  }
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: buildMe(),
    permissions: grantedCodes,
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (code: string) => grantedCodes.has(code),
    ...overrides,
  })
}

function mockChangePassword(mutateAsync = vi.fn().mockResolvedValue(undefined), isPending = false) {
  vi.mocked(useEasybizCoreApiAuthChangePassword).mockReturnValue({
    mutateAsync,
    isPending,
  } as unknown as ReturnType<typeof useEasybizCoreApiAuthChangePassword>)
  return mutateAsync
}

function renderProfile() {
  return render(
    <ToastProvider>
      <AccountProfile />
    </ToastProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  mockAuth()
  vi.mocked(usePermissionCatalog).mockReturnValue({ data: catalog } as unknown as ReturnType<typeof usePermissionCatalog>)
  vi.mocked(useTheme).mockReturnValue({
    theme: 'light',
    preference: 'light',
    setPreference: setPreferenceMock,
    setTheme: vi.fn(),
  })
  mockChangePassword()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AccountProfile', () => {
  it('renders the email, role chips, and approval-limit text', () => {
    renderProfile()
    expect(screen.getByText('sam@acme.test')).toBeInTheDocument()
    expect(screen.getByText('approver')).toBeInTheDocument()
    expect(screen.getByText('employee')).toBeInTheDocument()
    expect(screen.getByText('8 h')).toBeInTheDocument()
  })

  it('shows "No limit" when approval_limit is null', () => {
    mockAuth({ me: buildMe({ approval_limit: null }) })
    renderProfile()
    expect(screen.getByText('No limit')).toBeInTheDocument()
  })

  it('lists a held permission with its label + mono code and hides one the user lacks', () => {
    renderProfile()
    expect(screen.getByText('Approve or reject entries')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entry.approve')).toBeInTheDocument()
    expect(screen.queryByText('Manage every entry')).not.toBeInTheDocument()
    expect(screen.queryByText('timesheets.entry.manage')).not.toBeInTheDocument()
  })

  it('changing the Theme radio calls setPreference', async () => {
    renderProfile()
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(setPreferenceMock).toHaveBeenCalledWith('dark')
  })

  it('changing the Start page persists via useStartPage', async () => {
    renderProfile()
    await userEvent.click(screen.getByRole('combobox', { name: 'Start page' }))
    await userEvent.click(await screen.findByRole('option', { name: 'My time' }))
    expect(localStorage.getItem('easybiz-start-page')).toBe('/my-time')
  })

  it('a valid change-password submit calls the mutation, toasts success, and clears the form', async () => {
    const mutateAsync = mockChangePassword()
    renderProfile()
    await userEvent.type(screen.getByLabelText('Current password'), 'oldpass1')
    await userEvent.type(screen.getByLabelText('New password'), 'newpass123')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        data: { current_password: 'oldpass1', new_password: 'newpass123' },
      }),
    )
    expect(await screen.findByText('Password changed')).toBeInTheDocument()
    expect(screen.getByLabelText<HTMLInputElement>('Current password').value).toBe('')
    expect(screen.getByLabelText<HTMLInputElement>('New password').value).toBe('')
  })

  it('surfaces a rejected mutation detail as the form error and does not clear', async () => {
    const mutateAsync = vi
      .fn()
      .mockRejectedValue(new ApiError({ status: 400, code: 'bad_request', detail: 'current password is incorrect' }))
    mockChangePassword(mutateAsync)
    renderProfile()
    await userEvent.type(screen.getByLabelText('Current password'), 'wrongpass')
    await userEvent.type(screen.getByLabelText('New password'), 'newpass123')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('current password is incorrect')).toBeInTheDocument()
    expect(screen.getByLabelText<HTMLInputElement>('Current password').value).toBe('wrongpass')
  })
})

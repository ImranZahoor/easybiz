import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type MeOut } from '@easybiz/api-client'
import { useTheme } from '@easybiz/ui'
import { AccountPreferences } from './AccountPreferences'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('@easybiz/ui', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/ui')>('@easybiz/ui')
  return { ...actual, useTheme: vi.fn() }
})

const setPreferenceMock = vi.fn()

const me: MeOut = {
  id: 'user-1',
  email: 'sam@acme.test',
  name: 'Sam Rivera',
  roles: ['approver'],
  approval_limit: 8,
  permissions: ['timesheets.entry.approve'],
  menu: [
    { module: 'home', label: 'Home', route: '/' },
    { module: 'timesheets', label: 'My time', route: '/my-time' },
  ],
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me,
    permissions: new Set(me.permissions),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (code: string) => me.permissions.includes(code),
    ...overrides,
  })
}

beforeEach(() => {
  localStorage.clear()
  mockAuth()
  vi.mocked(useTheme).mockReturnValue({
    theme: 'light',
    preference: 'light',
    setPreference: setPreferenceMock,
    setTheme: vi.fn(),
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AccountPreferences', () => {
  it('changing the Theme radio calls setPreference', async () => {
    render(<AccountPreferences />)
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(setPreferenceMock).toHaveBeenCalledWith('dark')
  })

  it('changing the Start page persists via useStartPage', async () => {
    render(<AccountPreferences />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Start page' }))
    await userEvent.click(await screen.findByRole('option', { name: 'My time' }))
    expect(localStorage.getItem('easybiz-start-page')).toBe('/my-time')
  })
})

import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type PermissionGroupOut } from '@easybiz/api-client'
import { AccountAccess } from './AccountAccess'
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

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: null,
    permissions: grantedCodes,
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (code: string) => grantedCodes.has(code),
    ...overrides,
  })
}

function mockCatalog(data: PermissionGroupOut[] = catalog) {
  vi.mocked(usePermissionCatalog).mockReturnValue({ data } as unknown as ReturnType<typeof usePermissionCatalog>)
}

beforeEach(() => {
  mockAuth()
  mockCatalog()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AccountAccess', () => {
  it('lists a held permission with its label + mono code and hides one the user lacks', () => {
    render(<AccountAccess />)
    expect(screen.getByText('Approve or reject entries')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entry.approve')).toBeInTheDocument()
    expect(screen.queryByText('Manage every entry')).not.toBeInTheDocument()
    expect(screen.queryByText('timesheets.entry.manage')).not.toBeInTheDocument()
  })

  it('shows an empty state when the user holds none of the catalog permissions', () => {
    mockAuth({ hasPermission: () => false })
    render(<AccountAccess />)
    expect(screen.getByText('No permissions')).toBeInTheDocument()
    expect(screen.queryByText('Approve or reject entries')).not.toBeInTheDocument()
  })
})

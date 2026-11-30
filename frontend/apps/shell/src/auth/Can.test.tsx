import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Can } from './Can'
import { useAuth, type AuthContextValue } from './AuthContext'

vi.mock('./AuthContext', async () => {
  const actual = await vi.importActual<typeof import('./AuthContext')>('./AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

/** Mirrors the backend's has_permission semantics for the mocked useAuth. */
function matches(permissions: Set<string>, code: string): boolean {
  if (permissions.has('*') || permissions.has(code)) return true
  return permissions.has(`${code.split('.')[0]}.*`)
}

function mockPermissions(granted: string[]) {
  const permissions = new Set(granted)
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: null,
    permissions,
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (code: string) => matches(permissions, code),
  } satisfies AuthContextValue)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Can', () => {
  it('hides children without the permission', () => {
    mockPermissions([])
    render(
      <Can permission="core.user.read">
        <div>Secret</div>
      </Can>,
    )
    expect(screen.queryByText('Secret')).not.toBeInTheDocument()
  })

  it('shows children with the exact permission', () => {
    mockPermissions(['core.user.read'])
    render(
      <Can permission="core.user.read">
        <div>Secret</div>
      </Can>,
    )
    expect(screen.getByText('Secret')).toBeInTheDocument()
  })

  it('matches a module wildcard, e.g. core.* grants core.user.read', () => {
    mockPermissions(['core.*'])
    render(
      <Can permission="core.user.read">
        <div>Secret</div>
      </Can>,
    )
    expect(screen.getByText('Secret')).toBeInTheDocument()
  })

  it('renders the fallback when the permission is missing', () => {
    mockPermissions([])
    render(
      <Can permission="core.user.read" fallback={<div>Not allowed</div>}>
        <div>Secret</div>
      </Can>,
    )
    expect(screen.getByText('Not allowed')).toBeInTheDocument()
    expect(screen.queryByText('Secret')).not.toBeInTheDocument()
  })
})

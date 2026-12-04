import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type ApiKeyCreatedOut, type ApiKeyOut, type PermissionGroupOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ApiKeys } from './ApiKeys'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useApiKeys,
  useCreateApiKey,
  useInvalidateApiKeys,
  usePermissionCatalog,
  useRevokeApiKey,
} from './apiKeyAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./apiKeyAdmin', async () => {
  const actual = await vi.importActual<typeof import('./apiKeyAdmin')>('./apiKeyAdmin')
  return {
    ...actual,
    useApiKeys: vi.fn(),
    useRevokeApiKey: vi.fn(),
    useCreateApiKey: vi.fn(),
    usePermissionCatalog: vi.fn(),
    useInvalidateApiKeys: vi.fn(),
  }
})

const catalog: PermissionGroupOut[] = [
  {
    module: 'core',
    permissions: [
      { code: 'core.user.read', description: 'See users' },
      { code: 'core.user.manage', description: 'Manage users' },
    ],
  },
]

function makeKey(overrides: Partial<ApiKeyOut> = {}): ApiKeyOut {
  return {
    id: 'key-1',
    name: 'CI deploy',
    prefix: 'eb_live_ab12',
    permissions: ['core.user.read'],
    created_at: '2026-09-02T00:00:00Z',
    expires_at: null,
    last_used_at: null,
    revoked_at: null,
    on_behalf_of_user: null,
    tool_allowlist: [],
    scope: 'read',
    ...overrides,
  }
}

function mockKeys(keys: ApiKeyOut[]) {
  vi.mocked(useApiKeys).mockReturnValue({ data: keys, isLoading: false } as unknown as ReturnType<typeof useApiKeys>)
}

function mockRevoke(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRevokeApiKey).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useRevokeApiKey>)
  return mutateAsync
}

function mockCreate(mutateAsync = vi.fn().mockResolvedValue(createdKey)) {
  vi.mocked(useCreateApiKey).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<typeof useCreateApiKey>)
  return mutateAsync
}

function mockAuth(hasPermission: (code: string) => boolean = () => true) {
  vi.mocked(useAuth).mockReturnValue({ hasPermission } as unknown as AuthContextValue)
}

const createdKey: ApiKeyCreatedOut = { ...makeKey({ id: 'key-new', name: 'bot' }), secret: 'eb_live_zz99.supersecretplaintext' }
const invalidate = vi.fn().mockResolvedValue(undefined)

function renderApiKeys() {
  return render(
    <ToastProvider>
      <ApiKeys />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  mockAuth()
  mockRevoke()
  mockCreate()
  vi.mocked(useInvalidateApiKeys).mockReturnValue(invalidate)
  vi.mocked(usePermissionCatalog).mockReturnValue({ data: catalog } as unknown as ReturnType<typeof usePermissionCatalog>)
})

describe('ApiKeys list + revoke', () => {
  it('lists keys with a masked prefix (never a secret), scope, and a status chip', () => {
    mockKeys([makeKey()])
    renderApiKeys()

    expect(screen.getByText('CI deploy')).toBeInTheDocument()
    expect(screen.getByText('eb_live_ab12••••')).toBeInTheDocument()
    expect(screen.queryByText(/eb_live_ab12\.\w/)).not.toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
  })

  it('shows Revoked and offers no revoke action for a revoked key', () => {
    mockKeys([makeKey({ revoked_at: '2026-10-01T00:00:00Z' })])
    renderApiKeys()

    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revoke…' })).not.toBeInTheDocument()
  })

  it('shows Expired for a past-expiry unrevoked key', () => {
    mockKeys([makeKey({ expires_at: '2020-01-01T00:00:00Z' })])
    renderApiKeys()

    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revoke…' })).not.toBeInTheDocument()
  })

  it('revokes an active key via the confirm panel', async () => {
    mockKeys([makeKey()])
    const revoke = mockRevoke()
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'Revoke…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Revoke key' }))

    await waitFor(() => expect(revoke).toHaveBeenCalledWith({ keyId: 'key-1' }))
    expect(invalidate).toHaveBeenCalled()
  })

  it('surfaces a toast when revoke fails', async () => {
    mockKeys([makeKey()])
    mockRevoke(vi.fn().mockRejectedValue(new ApiError({ status: 409, code: 'conflict', detail: 'key in use' })))
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'Revoke…' }))
    await userEvent.click(screen.getByRole('button', { name: 'Revoke key' }))

    expect(await screen.findByText("Couldn't revoke key")).toBeInTheDocument()
  })
})

describe('ApiKeys create', () => {
  it('creates a key with name + picked permissions + scope and shows the one-time secret', async () => {
    mockKeys([])
    const create = mockCreate()
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'New key' }))
    await userEvent.type(screen.getByLabelText('Name'), 'bot')
    await userEvent.click(screen.getByLabelText(/core\.user\.read/))
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }))

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        data: { name: 'bot', permissions: ['core.user.read'], scope: 'read', expires_at: null },
      }),
    )
    // The one-time secret is shown exactly once, in the success panel.
    expect(await screen.findByDisplayValue('eb_live_zz99.supersecretplaintext')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalled()
  })

  it('does not resurface the secret after the panel closes and reopens', async () => {
    mockKeys([])
    mockCreate()
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'New key' }))
    await userEvent.type(screen.getByLabelText('Name'), 'bot')
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }))
    expect(await screen.findByDisplayValue('eb_live_zz99.supersecretplaintext')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    await userEvent.click(screen.getByRole('button', { name: 'New key' }))

    expect(screen.queryByDisplayValue('eb_live_zz99.supersecretplaintext')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })

  it('hides the permission picker and still creates a name-only key without core.role.read', async () => {
    mockKeys([])
    mockAuth((code) => code !== 'core.role.read')
    const create = mockCreate()
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'New key' }))
    expect(screen.queryByLabelText(/core\.user\.read/)).not.toBeInTheDocument()
    expect(screen.getByText(/view-roles permission/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Name'), 'bot')
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }))

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        data: { name: 'bot', permissions: [], scope: 'read', expires_at: null },
      }),
    )
  })

  it('does not create a second key when Ctrl+Enter double-fires while the first create is pending', async () => {
    mockKeys([])
    let pending = false
    const mutateAsync = vi.fn().mockImplementation(() => {
      pending = true
      return new Promise<ApiKeyCreatedOut>(() => {})
    })
    vi.mocked(useCreateApiKey).mockReturnValue({
      mutateAsync,
      get isPending() {
        return pending
      },
    } as unknown as ReturnType<typeof useCreateApiKey>)
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'New key' }))
    const nameInput = screen.getByLabelText('Name')
    await userEvent.type(nameInput, 'bot')
    nameInput.focus()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    await userEvent.keyboard('{Control>}{Enter}{/Control}')

    expect(mutateAsync).toHaveBeenCalledTimes(1)
  })

  it('surfaces a toast and keeps the panel open when create 422s', async () => {
    mockKeys([])
    mockCreate(vi.fn().mockRejectedValue(new ApiError({ status: 422, code: 'validation', detail: 'cannot grant' })))
    renderApiKeys()

    await userEvent.click(screen.getByRole('button', { name: 'New key' }))
    await userEvent.type(screen.getByLabelText('Name'), 'bot')
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }))

    expect(await screen.findByText("Couldn't create key")).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
  })
})

import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type ApiKeyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ApiKeys } from './ApiKeys'
import { useApiKeys, useInvalidateApiKeys, useRevokeApiKey } from './apiKeyAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./apiKeyAdmin', async () => {
  const actual = await vi.importActual<typeof import('./apiKeyAdmin')>('./apiKeyAdmin')
  return { ...actual, useApiKeys: vi.fn(), useRevokeApiKey: vi.fn(), useInvalidateApiKeys: vi.fn() }
})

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
  vi.mocked(useInvalidateApiKeys).mockReturnValue(invalidate)
})

describe('ApiKeys', () => {
  it('lists keys with a masked prefix (never a secret), scope, and a status chip', () => {
    mockKeys([makeKey()])
    mockRevoke()
    renderApiKeys()

    expect(screen.getByText('CI deploy')).toBeInTheDocument()
    expect(screen.getByText('eb_live_ab12••••')).toBeInTheDocument()
    // The secret portion is never rendered — only the public prefix plus a mask.
    expect(screen.queryByText(/eb_live_ab12\.\w/)).not.toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
  })

  it('shows Revoked and offers no revoke action for a revoked key', () => {
    mockKeys([makeKey({ revoked_at: '2026-10-01T00:00:00Z' })])
    mockRevoke()
    renderApiKeys()

    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revoke…' })).not.toBeInTheDocument()
  })

  it('shows Expired for a past-expiry unrevoked key', () => {
    mockKeys([makeKey({ expires_at: '2020-01-01T00:00:00Z' })])
    mockRevoke()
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

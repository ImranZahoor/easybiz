import { afterEach, describe, expect, it, vi } from 'vitest'

import * as auth from './auth'
import { platformFetch } from './platformMutator'
import { setPlatformToken } from './platformAuth'

afterEach(() => {
  vi.restoreAllMocks()
  setPlatformToken(null)
})

describe('platformFetch', () => {
  it('sends the platform bearer token and base', async () => {
    setPlatformToken('t')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))

    await platformFetch({ url: '/api/platform/me', method: 'GET' }, { fetch: fetchMock })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/api/platform')
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBe('Bearer t')
  })

  it('throws an ApiError on 401 and never calls the tenant refresh', async () => {
    const refreshSpy = vi.spyOn(auth, 'refreshAccessToken')
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 401 }))

    await expect(
      platformFetch({ url: '/api/platform/me', method: 'GET' }, { fetch: fetchMock }),
    ).rejects.toMatchObject({ status: 401 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(refreshSpy).not.toHaveBeenCalled()
  })

  it('parses the envelope via the shared helper', async () => {
    const body = {
      detail: 'validation failed',
      code: 'validation.failed',
      errors: [{ field: 'email', code: 'required', message: 'required' }],
      request_id: 'r1',
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 422 }))

    await expect(
      platformFetch({ url: '/api/platform/auth/login', method: 'POST' }, { fetch: fetchMock }),
    ).rejects.toMatchObject({ status: 422, code: 'validation.failed', errors: [{ field: 'email' }] })
  })
})

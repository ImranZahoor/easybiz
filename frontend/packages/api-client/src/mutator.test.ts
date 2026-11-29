import { afterEach, describe, expect, it, vi } from 'vitest'

import * as auth from './auth'
import { customFetch } from './mutator'

afterEach(() => {
  vi.restoreAllMocks()
  auth.setAccessToken(null)
})

describe('customFetch', () => {
  it('retries once after a 401 then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 })) // first call: 401
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    // refresh resolves a new token:
    vi.spyOn(auth, 'refreshAccessToken').mockResolvedValue('new-token')

    const out = await customFetch({ url: '/x', method: 'GET' }, { fetch: fetchMock })

    expect(out).toEqual({ ok: true })
    expect(auth.refreshAccessToken).toHaveBeenCalledTimes(1)
  })

  it('parses the error envelope on 422', async () => {
    const body = {
      detail: 'validation failed',
      code: 'validation.failed',
      errors: [{ field: 'code', code: 'exists', message: 'taken' }],
      request_id: 'r1',
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 422 }))

    await expect(
      customFetch({ url: '/x', method: 'POST' }, { fetch: fetchMock }),
    ).rejects.toMatchObject({ status: 422, code: 'validation.failed', errors: [{ field: 'code' }] })
  })

  it('does not loop: a second 401 rejects', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 401 }))
    vi.spyOn(auth, 'refreshAccessToken').mockResolvedValue('t')

    await expect(
      customFetch({ url: '/x', method: 'GET' }, { fetch: fetchMock }),
    ).rejects.toMatchObject({ status: 401 })
    expect(auth.refreshAccessToken).toHaveBeenCalledTimes(1)
  })

  it('rejects with an ApiError carrying the raw text on a non-JSON error body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502 }))

    await expect(
      customFetch({ url: '/x', method: 'GET' }, { fetch: fetchMock }),
    ).rejects.toMatchObject({ status: 502, detail: '<html>502</html>' })
  })

  it('attaches the bearer token from the auth store', async () => {
    auth.setAccessToken('stored-token')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))

    await customFetch({ url: '/x', method: 'GET' }, { fetch: fetchMock })

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBe('Bearer stored-token')
  })
})

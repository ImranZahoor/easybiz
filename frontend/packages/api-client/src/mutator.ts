import { getAccessToken, refreshAccessToken } from './auth'
import { parseSuccess, toApiError } from './envelope'

/** The subset of request shape the generated orval client sends us. */
export interface CustomFetchConfig {
  url: string
  method: string
  params?: Record<string, unknown>
  data?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

export interface CustomFetchOptions {
  /** Injectable fetch implementation, for tests. Defaults to the global `fetch`. */
  fetch?: typeof fetch
}

function buildUrl(config: CustomFetchConfig): string {
  if (!config.params) return config.url
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(config.params)) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, String(item))
    } else {
      search.append(key, String(value))
    }
  }
  const query = search.toString()
  if (!query) return config.url
  return config.url.includes('?') ? `${config.url}&${query}` : `${config.url}?${query}`
}

function buildInit(config: CustomFetchConfig, token: string | null): RequestInit {
  const headers = new Headers(config.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // Never force Content-Type for a multipart body: the browser must set it
  // itself so it can append the generated boundary. Only default to JSON for
  // other (non-FormData) bodies.
  const isFormData = config.data instanceof FormData
  if (config.data !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const body =
    config.data === undefined
      ? undefined
      : isFormData || typeof config.data === 'string'
        ? (config.data as BodyInit)
        : JSON.stringify(config.data)

  return {
    method: config.method,
    headers,
    body,
    signal: config.signal,
  }
}

/**
 * The orval react-query mutator. Attaches `Authorization: Bearer <token>`
 * from the in-memory auth store; on a 401, refreshes the token once and
 * retries the original request. A second 401 (refresh didn't help, or the
 * retried request also fails) rejects with an ApiError — never loops.
 */
export async function customFetch<T>(
  config: CustomFetchConfig,
  options?: CustomFetchOptions,
): Promise<T> {
  const fetchImpl = options?.fetch ?? fetch

  const attempt = async (): Promise<Response> =>
    fetchImpl(buildUrl(config), buildInit(config, getAccessToken()))

  let response = await attempt()

  if (response.status === 401) {
    try {
      await refreshAccessToken(fetchImpl)
    } catch {
      throw await toApiError(response)
    }
    response = await attempt()
  }

  if (!response.ok) {
    throw await toApiError(response)
  }

  return parseSuccess<T>(response)
}

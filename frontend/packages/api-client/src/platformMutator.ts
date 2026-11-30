import { parseSuccess, toApiError } from './envelope'
import { getPlatformToken } from './platformAuth'

/** The subset of request shape the generated orval client sends us. */
export interface PlatformFetchConfig {
  url: string
  method: string
  params?: Record<string, unknown>
  data?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

export interface PlatformFetchOptions {
  /** Injectable fetch implementation, for tests. Defaults to the global `fetch`. */
  fetch?: typeof fetch
}

function buildUrl(config: PlatformFetchConfig): string {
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

function buildInit(config: PlatformFetchConfig, token: string | null): RequestInit {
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
 * The orval react-query mutator for the platform API. Attaches
 * `Authorization: Bearer <token>` from the in-memory platform token store.
 * The platform API has no refresh route, so unlike `customFetch` there is no
 * 401-retry branch: any non-2xx response rejects with an ApiError directly.
 */
export async function platformFetch<T>(
  config: PlatformFetchConfig,
  options?: PlatformFetchOptions,
): Promise<T> {
  const fetchImpl = options?.fetch ?? fetch

  const response = await fetchImpl(buildUrl(config), buildInit(config, getPlatformToken()))

  if (!response.ok) {
    throw await toApiError(response)
  }

  return parseSuccess<T>(response)
}

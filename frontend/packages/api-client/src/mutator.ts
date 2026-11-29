import { getAccessToken, refreshAccessToken } from './auth'

/** A single field-level validation error, as emitted by the backend's error envelope. */
export interface ApiFieldError {
  field: string
  code: string
  message: string
}

/**
 * Thrown by `customFetch` for any non-2xx response. Mirrors the backend's
 * error envelope (`{detail, code, errors, request_id}`) when the response
 * body parses as JSON; falls back to the raw response text otherwise, so a
 * non-JSON error body (e.g. an upstream 502 HTML page) never throws an
 * unhandled parse error.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: string
  readonly errors: ApiFieldError[]
  readonly requestId: string | null

  constructor(params: {
    status: number
    code: string
    detail: string
    errors?: ApiFieldError[]
    requestId?: string | null
  }) {
    super(params.detail)
    this.name = 'ApiError'
    this.status = params.status
    this.code = params.code
    this.detail = params.detail
    this.errors = params.errors ?? []
    this.requestId = params.requestId ?? null
  }
}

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
 * Parse a non-2xx response into an ApiError. Never throws: a body that isn't
 * valid JSON (or doesn't look like the envelope) falls back to raw text.
 */
async function toApiError(response: Response): Promise<ApiError> {
  const text = await response.text()

  let parsed: unknown
  try {
    parsed = text ? JSON.parse(text) : undefined
  } catch {
    parsed = undefined
  }

  if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
    const envelope = parsed as {
      detail?: string
      code?: string
      errors?: ApiFieldError[]
      request_id?: string | null
    }
    return new ApiError({
      status: response.status,
      code: envelope.code ?? 'error',
      detail: envelope.detail ?? text,
      errors: envelope.errors ?? [],
      requestId: envelope.request_id ?? null,
    })
  }

  return new ApiError({
    status: response.status,
    code: 'error',
    detail: text,
    errors: [],
    requestId: null,
  })
}

async function parseSuccess<T>(response: Response): Promise<T> {
  const text = await response.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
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

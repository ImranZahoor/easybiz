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

/**
 * Parse a non-2xx response into an ApiError. Never throws: a body that isn't
 * valid JSON (or doesn't look like the envelope) falls back to raw text.
 */
export async function toApiError(response: Response): Promise<ApiError> {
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

export async function parseSuccess<T>(response: Response): Promise<T> {
  const text = await response.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
  }
}

import { getAccessToken, refreshAccessToken } from './auth'
import { parseSuccess, toApiError } from './envelope'
import { buildInit, buildUrl, type RequestConfig, type RequestOptions } from './requestBuilder'

/**
 * The orval react-query mutator. Attaches `Authorization: Bearer <token>`
 * from the in-memory auth store; on a 401, refreshes the token once and
 * retries the original request. A second 401 (refresh didn't help, or the
 * retried request also fails) rejects with an ApiError — never loops.
 */
export async function customFetch<T>(
  config: RequestConfig,
  options?: RequestOptions,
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

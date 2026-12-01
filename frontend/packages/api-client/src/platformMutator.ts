import { parseSuccess, toApiError } from './envelope'
import { getPlatformToken } from './platformAuth'
import { buildInit, buildUrl, type RequestConfig, type RequestOptions } from './requestBuilder'

/**
 * The orval react-query mutator for the platform API. Attaches
 * `Authorization: Bearer <token>` from the in-memory platform token store.
 * The platform API has no refresh route, so unlike `customFetch` there is no
 * 401-retry branch: any non-2xx response rejects with an ApiError directly.
 */
export async function platformFetch<T>(
  config: RequestConfig,
  options?: RequestOptions,
): Promise<T> {
  const fetchImpl = options?.fetch ?? fetch

  const response = await fetchImpl(buildUrl(config), buildInit(config, getPlatformToken()))

  if (!response.ok) {
    throw await toApiError(response)
  }

  return parseSuccess<T>(response)
}

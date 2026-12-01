import { QueryClient } from '@tanstack/react-query'

import { ApiError } from './envelope'

function isRetryableStatus(status: number): boolean {
  // Retry network hiccups and server errors; never retry 4xx (client errors
  // are not transient — a 401 is already handled by the mutator's own
  // refresh-and-retry, and other 4xx won't succeed on retry).
  return status >= 500
}

/** True only on an initial-load failure (no cached data yet) — a background-refetch error must not throw and wipe an already-populated page. */
export function shouldThrowOnQueryError(_error: unknown, query: { state: { data: unknown } }): boolean {
  return query.state.data === undefined
}

/**
 * Shared TanStack QueryClient. Defaults avoid refetch storms (no refetch on
 * window focus) and avoid retrying requests that can't succeed by retrying
 * (4xx client errors), while still retrying transient server/network errors.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (failureCount >= 2) return false
        if (error instanceof ApiError) return isRetryableStatus(error.status)
        return true
      },
      throwOnError: shouldThrowOnQueryError,
    },
    mutations: {
      retry: false,
    },
  },
})

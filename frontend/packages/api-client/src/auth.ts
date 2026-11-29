// In-memory auth store read by the mutator. The shell sets the access token
// after login/refresh; nothing here persists to storage — that's a shell
// concern (e.g. refresh happens via an httpOnly cookie against /auth/refresh).

let accessToken: string | null = null

// A single in-flight refresh, shared by every concurrent caller. The backend's
// refresh token is single-use / rotating with reuse-detection: presenting an
// already-rotated token revokes the whole token family and force-logs-out the
// user (easybiz/core/users/refresh.py rotate() -> revoke_family). So several
// queries that 401 at once must NOT each POST /api/auth/refresh — that would
// replay the rotated cookie and kill the session. They all await this one.
let inFlightRefresh: Promise<string> | null = null

export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string | null): void {
  accessToken = token
}

async function doRefresh(fetchImpl: typeof fetch): Promise<string> {
  const response = await fetchImpl('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  })

  if (!response.ok) {
    setAccessToken(null)
    throw new Error(`refresh failed with status ${response.status}`)
  }

  const body = (await response.json()) as { access_token: string }
  setAccessToken(body.access_token)
  return body.access_token
}

/**
 * Rotate the refresh cookie and obtain a fresh access token.
 *
 * Calls POST /api/auth/refresh with credentials included (the refresh token
 * travels as an httpOnly cookie, never read from JS). On success, stores and
 * returns the new access token. On failure, clears the stored token and
 * rethrows so callers (the mutator's 401 handler) can surface the failure.
 *
 * Deduplicated: if a refresh is already in flight, returns that same promise
 * instead of starting a second POST (see `inFlightRefresh` above). The cached
 * promise is cleared once it settles, whether it resolved or rejected.
 */
export function refreshAccessToken(fetchImpl: typeof fetch = fetch): Promise<string> {
  if (inFlightRefresh) return inFlightRefresh

  const refresh = doRefresh(fetchImpl).finally(() => {
    inFlightRefresh = null
  })
  inFlightRefresh = refresh
  return refresh
}

// In-memory auth store read by the mutator. The shell sets the access token
// after login/refresh; nothing here persists to storage — that's a shell
// concern (e.g. refresh happens via an httpOnly cookie against /auth/refresh).

let accessToken: string | null = null

export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string | null): void {
  accessToken = token
}

/**
 * Rotate the refresh cookie and obtain a fresh access token.
 *
 * Calls POST /api/auth/refresh with credentials included (the refresh token
 * travels as an httpOnly cookie, never read from JS). On success, stores and
 * returns the new access token. On failure, clears the stored token and
 * rethrows so callers (the mutator's 401 handler) can surface the failure.
 */
export async function refreshAccessToken(fetchImpl: typeof fetch = fetch): Promise<string> {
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

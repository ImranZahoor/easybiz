import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  easybizCoreApiAuthMe,
  refreshAccessToken,
  setAccessToken,
  useEasybizCoreApiAuthLogin,
  useEasybizCoreApiAuthLogout,
  type MeOut,
} from '@easybiz/api-client'

export type AuthStatus = 'loading' | 'authed' | 'anon'

export interface AuthContextValue {
  status: AuthStatus
  me: MeOut | null
  permissions: Set<string>
  login: (email: string, password: string) => Promise<MeOut>
  logout: () => Promise<void>
  hasPermission: (code: string) => boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

/** Mirrors the backend's `has_permission` (easybiz/core/iam/service.py): exact match, `*`, or `<module>.*`. */
function matchesPermission(permissions: Set<string>, code: string): boolean {
  if (permissions.has('*') || permissions.has(code)) return true
  return permissions.has(`${code.split('.')[0]}.*`)
}

/**
 * Holds the in-memory session: the access token lives in `@easybiz/api-client`'s
 * auth store, this context tracks the derived `/auth/me` identity + status.
 *
 * On mount, attempts a silent `refreshAccessToken()` against the httpOnly
 * refresh cookie to restore a session across reloads; a rejection (no/expired
 * cookie) lands on `status: 'anon'` rather than throwing.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [me, setMe] = useState<MeOut | null>(null)

  const loginMutation = useEasybizCoreApiAuthLogin()
  const logoutMutation = useEasybizCoreApiAuthLogout()

  useEffect(() => {
    let cancelled = false

    async function restore() {
      try {
        const token = await refreshAccessToken()
        setAccessToken(token)
        const identity = await easybizCoreApiAuthMe()
        if (cancelled) return
        setMe(identity)
        setStatus('authed')
      } catch {
        if (cancelled) return
        setMe(null)
        setStatus('anon')
      }
    }

    restore()

    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(
    async (email: string, password: string) => {
      const token = await loginMutation.mutateAsync({ data: { email, password } })
      setAccessToken(token.access_token)
      const identity = await easybizCoreApiAuthMe()
      setMe(identity)
      setStatus('authed')
      return identity
    },
    [loginMutation],
  )

  const logout = useCallback(async () => {
    await logoutMutation.mutateAsync()
    setAccessToken(null)
    setMe(null)
    setStatus('anon')
  }, [logoutMutation])

  const permissions = useMemo(() => new Set(me?.permissions ?? []), [me])

  const hasPermission = useCallback(
    (code: string) => matchesPermission(permissions, code),
    [permissions],
  )

  const value = useMemo<AuthContextValue>(
    () => ({ status, me, permissions, login, logout, hasPermission }),
    [status, me, permissions, login, logout, hasPermission],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}

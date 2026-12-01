import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  easybizCorePlatformApiAuthMe,
  setPlatformToken,
  useEasybizCorePlatformApiAuthLogin,
  type PlatformMeOut,
} from '@easybiz/api-client'

export type PlatformAuthStatus = 'loading' | 'authed' | 'anon'

export interface PlatformAuthContextValue {
  status: PlatformAuthStatus
  me: PlatformMeOut | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const PlatformAuthContext = createContext<PlatformAuthContextValue | undefined>(undefined)

/**
 * Holds the in-memory platform session: the token lives in
 * `@easybiz/api-client`'s platform auth store, this context tracks the
 * derived `/platform/me` identity + status.
 *
 * The platform API has no refresh route, so unlike the tenant `AuthProvider`
 * there is no session-restore on mount — with no in-memory token yet, status
 * starts (and stays) `anon` until `login` succeeds.
 */
export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PlatformAuthStatus>('anon')
  const [me, setMe] = useState<PlatformMeOut | null>(null)

  const loginMutation = useEasybizCorePlatformApiAuthLogin()

  const login = useCallback(
    async (email: string, password: string) => {
      const token = await loginMutation.mutateAsync({ data: { email, password } })
      setPlatformToken(token.access_token)
      try {
        const identity = await easybizCorePlatformApiAuthMe()
        setMe(identity)
        setStatus('authed')
      } catch (error) {
        setPlatformToken(null)
        throw error
      }
    },
    [loginMutation.mutateAsync],
  )

  const logout = useCallback(() => {
    setPlatformToken(null)
    setMe(null)
    setStatus('anon')
  }, [])

  const value = useMemo<PlatformAuthContextValue>(
    () => ({ status, me, login, logout }),
    [status, me, login, logout],
  )

  return <PlatformAuthContext.Provider value={value}>{children}</PlatformAuthContext.Provider>
}

export function usePlatformAuth(): PlatformAuthContextValue {
  const context = useContext(PlatformAuthContext)
  if (!context) throw new Error('usePlatformAuth must be used within a PlatformAuthProvider')
  return context
}

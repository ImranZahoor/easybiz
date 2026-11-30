import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Spinner } from '@easybiz/ui'
import { usePlatformAuth } from './PlatformAuthContext'

export interface RequirePlatformAuthProps {
  children: ReactNode
}

/**
 * Platform route guard: `loading` shows a full-page Spinner (never reached in
 * practice since the platform session has no restore step, but kept for
 * shape-parity with the tenant guard); `anon` redirects to `/login`; `authed`
 * renders `children`.
 */
export function RequirePlatformAuth({ children }: RequirePlatformAuthProps) {
  const { status } = usePlatformAuth()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" label="Loading" />
      </div>
    )
  }

  if (status === 'anon') {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

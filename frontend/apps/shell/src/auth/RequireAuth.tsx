import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Spinner } from '@easybiz/ui'
import { useAuth } from './AuthContext'

export interface RequireAuthProps {
  children: ReactNode
}

/**
 * Route guard: while the session is being restored, shows a full-page
 * Spinner; once resolved, either renders `children` (authed) or redirects to
 * `/login` (anon) — carrying the intended location in router state so Login
 * can send the user back after a successful sign-in.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" label="Loading" />
      </div>
    )
  }

  if (status === 'anon') {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}

import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'

export interface CanProps {
  permission: string
  children: ReactNode
  /** Rendered instead of `children` when the permission is missing. Defaults to nothing. */
  fallback?: ReactNode
}

/**
 * UX-only permission gate — renders `children` iff `hasPermission(permission)`.
 * The server remains the authority: this never replaces a 403 check server-side,
 * it only hides controls the user can't use.
 */
export function Can({ permission, children, fallback = null }: CanProps) {
  const { hasPermission } = useAuth()
  return <>{hasPermission(permission) ? children : fallback}</>
}

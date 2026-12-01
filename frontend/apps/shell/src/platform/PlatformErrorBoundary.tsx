import { Navigate, useRouteError } from 'react-router-dom'
import { ApiError } from '@easybiz/api-client'
import { NotFound } from '../app/errorPages/NotFound'

/**
 * Platform route-level `errorElement`. Mirrors the tenant `ErrorBoundary`
 * but platform-simple: a 401 (the platform token expired/was revoked
 * mid-visit) redirects to `/login`; anything else falls through to the
 * generic `NotFound` page, showing the `request_id` when available.
 */
export function PlatformErrorBoundary() {
  const error = useRouteError()

  if (error instanceof ApiError) {
    if (error.status === 401) {
      return <Navigate to="/login" replace />
    }

    return <NotFound description={error.detail} requestId={error.requestId} />
  }

  return <NotFound description={error instanceof Error ? error.message : undefined} />
}

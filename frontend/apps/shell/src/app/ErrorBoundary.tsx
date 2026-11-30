import { Navigate, useRouteError } from 'react-router-dom'
import { ApiError } from '@easybiz/api-client'
import { ModuleNotEnabled } from './errorPages/ModuleNotEnabled'
import { NotAllowed } from './errorPages/NotAllowed'
import { NotFound } from './errorPages/NotFound'

/**
 * Route-level `errorElement`, mounted on the `/` (`AppLayout`) route so it
 * catches anything a nested route throws (loaders, actions, or render).
 * Maps the thrown `ApiError` to the matching page per the error envelope's
 * `status`/`code`:
 *  - 401 → redirect to `/login` (the session expired/was revoked mid-visit)
 *  - 404 with `code === 'module.not_enabled'` → `ModuleNotEnabled`
 *  - 403 → `NotAllowed`
 *  - anything else (other statuses, or a non-`ApiError` throw) → `NotFound`,
 *    showing the `request_id` when the error carried one.
 */
export function ErrorBoundary() {
  const error = useRouteError()

  if (error instanceof ApiError) {
    if (error.status === 401) {
      return <Navigate to="/login" replace />
    }

    if (error.status === 404 && error.code === 'module.not_enabled') {
      return <ModuleNotEnabled description={error.detail} />
    }

    if (error.status === 403) {
      return <NotAllowed description={error.detail} />
    }

    return <NotFound description={error.detail} requestId={error.requestId} />
  }

  return <NotFound description={error instanceof Error ? error.message : undefined} />
}

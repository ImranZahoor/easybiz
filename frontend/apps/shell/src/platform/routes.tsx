import { Navigate, type RouteObject } from 'react-router-dom'
import { PlatformLayout } from './PlatformLayout'
import { PlatformErrorBoundary } from './PlatformErrorBoundary'
import { PlatformLogin } from './PlatformLogin'
import { RequirePlatformAuth } from './RequirePlatformAuth'
import { ComingSoon } from './ComingSoon'
import { TenantsList } from './TenantsList'
import { NotFound } from '../app/errorPages/NotFound'

// Child routes under the guarded PlatformLayout shell. Exported for route-level tests.
// errorElement lives on each child (not the parent `/`) so a thrown error renders the
// matching error page inside PlatformLayout's content area — the sidebar + topbar stay.
export const platformChildRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/tenants" replace /> },
  { path: 'tenants', element: <TenantsList />, errorElement: <PlatformErrorBoundary /> },
  // Detail (A2) and create wizard (A3) land later; placeholders keep the routes real now.
  { path: 'tenants/:slug', element: <ComingSoon label="Tenant detail" />, errorElement: <PlatformErrorBoundary /> },
  { path: 'tenants/new', element: <ComingSoon label="Create tenant" />, errorElement: <PlatformErrorBoundary /> },
  {
    path: 'module-catalog',
    element: <ComingSoon label="Module catalog" />,
    errorElement: <PlatformErrorBoundary />,
  },
  { path: 'operators', element: <ComingSoon label="Operators" />, errorElement: <PlatformErrorBoundary /> },
  { path: 'audit-log', element: <ComingSoon label="Audit log" />, errorElement: <PlatformErrorBoundary /> },
  { path: '*', element: <NotFound />, errorElement: <PlatformErrorBoundary /> },
]

export const platformRoutes: RouteObject[] = [
  { path: '/login', element: <PlatformLogin /> },
  {
    path: '/',
    element: (
      <RequirePlatformAuth>
        <PlatformLayout />
      </RequirePlatformAuth>
    ),
    children: platformChildRoutes,
  },
]

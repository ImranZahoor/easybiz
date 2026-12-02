import { Navigate, type RouteObject } from 'react-router-dom'
import { PlatformLayout } from './PlatformLayout'
import { PlatformErrorBoundary } from './PlatformErrorBoundary'
import { PlatformLogin } from './PlatformLogin'
import { PlatformAcceptInvite } from './PlatformAcceptInvite'
import { RequirePlatformAuth } from './RequirePlatformAuth'
import { AuditLog } from './AuditLog'
import { ComingSoon } from './ComingSoon'
import { CreateTenant } from './CreateTenant'
import { Operators } from './Operators'
import { TenantDetail } from './TenantDetail'
import { TenantsList } from './TenantsList'
import { NotFound } from '../app/errorPages/NotFound'

// Child routes under the guarded PlatformLayout shell. Exported for route-level tests.
// errorElement lives on each child (not the parent `/`) so a thrown error renders the
// matching error page inside PlatformLayout's content area — the sidebar + topbar stay.
export const platformChildRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/tenants" replace /> },
  { path: 'tenants', element: <TenantsList />, errorElement: <PlatformErrorBoundary /> },
  { path: 'tenants/new', element: <CreateTenant />, errorElement: <PlatformErrorBoundary /> },
  { path: 'tenants/:slug', element: <TenantDetail />, errorElement: <PlatformErrorBoundary /> },
  {
    path: 'module-catalog',
    element: <ComingSoon label="Module catalog" />,
    errorElement: <PlatformErrorBoundary />,
  },
  { path: 'operators', element: <Operators />, errorElement: <PlatformErrorBoundary /> },
  { path: 'audit-log', element: <AuditLog />, errorElement: <PlatformErrorBoundary /> },
  { path: '*', element: <NotFound />, errorElement: <PlatformErrorBoundary /> },
]

export const platformRoutes: RouteObject[] = [
  { path: '/login', element: <PlatformLogin /> },
  { path: '/accept-invite', element: <PlatformAcceptInvite /> },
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

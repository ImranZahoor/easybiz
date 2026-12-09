import { Navigate, type RouteObject } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFound } from './errorPages/NotFound'
import { RequireAuth } from '../auth/RequireAuth'
import { Modules } from '../routes/admin/Modules'
import { AcceptInvite } from '../routes/AcceptInvite'
import { Account } from '../routes/account/Account'
import { DesignSystem } from '../routes/DesignSystem'
import { Home } from '../routes/Home'
import { Login } from '../routes/Login'
import { ApiKeys } from '../routes/apikeys/ApiKeys'
import { AuditLog } from '../routes/audit/AuditLog'
import { OrgTree } from '../routes/org/OrgTree'
import { Policies } from '../routes/policies/Policies'
import { Roles } from '../routes/roles/Roles'
import { Settings } from '../routes/settings/Settings'
import { MyTime } from '../routes/timesheets/MyTime'
import { Projects } from '../routes/timesheets/Projects'
import { ReviewQueue } from '../routes/timesheets/ReviewQueue'
import { Users } from '../routes/users/Users'

// Child routes under the authed AppLayout shell. Exported for route-level tests.
// errorElement lives on each child (not the parent `/`) so a thrown ApiError
// renders the matching error page inside AppLayout's content area — the sidebar
// + topbar stay. The 401 case inside ErrorBoundary still redirects to /login.
export const appChildRoutes: RouteObject[] = [
  { index: true, element: <Home />, errorElement: <ErrorBoundary /> },
  // `/timesheets` is the server menu's canonical timesheets route (the module home =
  // My time); `/timesheets/my-time` renders the same screen so older links still resolve.
  { path: 'timesheets', element: <MyTime />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/my-time', element: <MyTime />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/review', element: <ReviewQueue />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/projects', element: <Projects />, errorElement: <ErrorBoundary /> },
  { path: 'users', element: <Users />, errorElement: <ErrorBoundary /> },
  { path: 'roles', element: <Roles />, errorElement: <ErrorBoundary /> },
  { path: 'org-tree', element: <OrgTree />, errorElement: <ErrorBoundary /> },
  { path: 'policies', element: <Policies />, errorElement: <ErrorBoundary /> },
  { path: 'apikeys', element: <ApiKeys />, errorElement: <ErrorBoundary /> },
  { path: 'settings', element: <Settings />, errorElement: <ErrorBoundary /> },
  { path: 'audit-log', element: <AuditLog />, errorElement: <ErrorBoundary /> },
  { path: 'modules', element: <Modules />, errorElement: <ErrorBoundary /> },
  { path: 'account', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/access', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/preferences', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/sessions', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/notifications', element: <Account />, errorElement: <ErrorBoundary /> },
  // Sessions moved under Account (Task 6) — the old standalone page just redirects.
  { path: 'sessions', element: <Navigate to="/account/sessions" replace />, errorElement: <ErrorBoundary /> },
  // Any unmatched path (e.g. a menu route with no built screen yet) renders NotFound
  // inside the shell rather than white-screening via the router's default error element.
  { path: '*', element: <NotFound />, errorElement: <ErrorBoundary /> },
]

export const appRoutes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  { path: '/accept-invite', element: <AcceptInvite /> },
  { path: '/design-system', element: <DesignSystem /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: appChildRoutes,
  },
]

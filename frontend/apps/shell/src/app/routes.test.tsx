import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Outlet, useRoutes, type RouteObject } from 'react-router-dom'
import { appChildRoutes } from './routes'

// Route-resolution test: the screens are mocked to markers so this asserts which
// route each path maps to, not the screens' internals. Guards the server-menu
// contract — every `/auth/me` route must resolve to a screen, and an unmatched
// path must render NotFound (never white-screen the shell).

// MyHrLayout (the real /my-hr component) calls useAuth to gate its tabs; the route
// tree renders outside AuthProvider here, so stub useAuth to a permissive context.
vi.mock('../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../auth/AuthContext')>('../auth/AuthContext')
  return { ...actual, useAuth: (() => ({ hasPermission: () => true })) as unknown as typeof actual.useAuth }
})
vi.mock('../routes/timesheets/MyTime', () => ({ MyTime: () => <div>MY_TIME</div> }))
vi.mock('../routes/timesheets/ReviewQueue', () => ({ ReviewQueue: () => <div>REVIEW_QUEUE</div> }))
vi.mock('../routes/timesheets/Projects', () => ({ Projects: () => <div>PROJECTS</div> }))
vi.mock('../routes/admin/Modules', () => ({ Modules: () => <div>MODULES</div> }))
vi.mock('../routes/users/Users', () => ({ Users: () => <div>USERS</div> }))
vi.mock('../routes/roles/Roles', () => ({ Roles: () => <div>ROLES</div> }))
vi.mock('../routes/account/Account', () => ({ Account: () => <div>ACCOUNT</div> }))
vi.mock('../routes/hrms/Employees', () => ({ Employees: () => <div>EMPLOYEES</div> }))
vi.mock('../routes/hrms/EmployeeDetail', () => ({ EmployeeDetail: () => <div>EMPLOYEE_DETAIL</div> }))
vi.mock('../routes/hrms/Positions', () => ({ Positions: () => <div>POSITIONS</div> }))
vi.mock('../routes/hrms/CustomFields', () => ({ CustomFields: () => <div>CUSTOM_FIELDS</div> }))
vi.mock('../routes/hrms/LeaveInbox', () => ({ LeaveInbox: () => <div>LEAVE_INBOX</div> }))
vi.mock('../routes/hrms/LeaveTypes', () => ({ LeaveTypes: () => <div>LEAVE_TYPES</div> }))
vi.mock('../routes/hrms/Calendars', () => ({ Calendars: () => <div>CALENDARS</div> }))
vi.mock('../routes/hrms/Accrual', () => ({ Accrual: () => <div>ACCRUAL</div> }))
vi.mock('../routes/myhr/MyProfile', () => ({ MyProfile: () => <div>MY_PROFILE</div> }))
vi.mock('../routes/myhr/MyLeave', () => ({ MyLeave: () => <div>MY_LEAVE</div> }))
vi.mock('../routes/Home', () => ({ Home: () => <div>HOME</div> }))
vi.mock('./errorPages/NotFound', () => ({ NotFound: () => <div>NOT_FOUND</div> }))

// `useRoutes` renders the route tree inside the ambient router context without spinning
// up a data router — `createMemoryRouter`/`RouterProvider` chokes on the `<Navigate>`
// in the /sessions redirect in this test environment (same reason the platform route
// tests and the tenant RequireAuth/ErrorBoundary tests use plain MemoryRouter).
const wrapped: RouteObject[] = [{ path: '/', element: <Outlet />, children: appChildRoutes }]

function RouteTree() {
  return useRoutes(wrapped)
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RouteTree />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('appChildRoutes', () => {
  it('resolves the server menu route /timesheets to My time (the regression)', () => {
    renderAt('/timesheets')
    expect(screen.getByText('MY_TIME')).toBeInTheDocument()
  })

  it('resolves /timesheets/projects to Projects', () => {
    renderAt('/timesheets/projects')
    expect(screen.getByText('PROJECTS')).toBeInTheDocument()
  })

  it('keeps the legacy /timesheets/my-time path rendering My time', () => {
    renderAt('/timesheets/my-time')
    expect(screen.getByText('MY_TIME')).toBeInTheDocument()
  })

  it('keeps /timesheets/review reachable', () => {
    renderAt('/timesheets/review')
    expect(screen.getByText('REVIEW_QUEUE')).toBeInTheDocument()
  })

  it('resolves /users to Users', () => {
    renderAt('/users')
    expect(screen.getByText('USERS')).toBeInTheDocument()
  })

  it('resolves /roles to Roles', () => {
    renderAt('/roles')
    expect(screen.getByText('ROLES')).toBeInTheDocument()
  })

  it('resolves /account to the Account screen', () => {
    renderAt('/account')
    expect(screen.getByText('ACCOUNT')).toBeInTheDocument()
  })

  it('resolves /account/notifications to the Account screen', () => {
    renderAt('/account/notifications')
    expect(screen.getByText('ACCOUNT')).toBeInTheDocument()
  })

  it('resolves /account/access to the Account screen', () => {
    renderAt('/account/access')
    expect(screen.getByText('ACCOUNT')).toBeInTheDocument()
  })

  it('resolves /account/preferences to the Account screen', () => {
    renderAt('/account/preferences')
    expect(screen.getByText('ACCOUNT')).toBeInTheDocument()
  })

  it('redirects the old /sessions path to /account/sessions', async () => {
    renderAt('/sessions')
    // <Navigate> resolves asynchronously in the data router — await the redirected screen.
    expect(await screen.findByText('ACCOUNT')).toBeInTheDocument()
  })

  it('resolves /hrms/employees to the Employees screen', () => {
    renderAt('/hrms/employees')
    expect(screen.getByText('EMPLOYEES')).toBeInTheDocument()
  })

  it('resolves /hrms/employees/:id to the EmployeeDetail screen', () => {
    renderAt('/hrms/employees/emp-1')
    expect(screen.getByText('EMPLOYEE_DETAIL')).toBeInTheDocument()
  })

  it('resolves /hrms/positions to the Positions screen', () => {
    renderAt('/hrms/positions')
    expect(screen.getByText('POSITIONS')).toBeInTheDocument()
  })

  it('resolves /hrms/custom-fields to the CustomFields screen', () => {
    renderAt('/hrms/custom-fields')
    expect(screen.getByText('CUSTOM_FIELDS')).toBeInTheDocument()
  })

  it('resolves /hrms/leave to the LeaveInbox screen', () => {
    renderAt('/hrms/leave')
    expect(screen.getByText('LEAVE_INBOX')).toBeInTheDocument()
  })

  it('resolves /hrms/leave-types to the LeaveTypes screen', () => {
    renderAt('/hrms/leave-types')
    expect(screen.getByText('LEAVE_TYPES')).toBeInTheDocument()
  })

  it('resolves /hrms/calendars to the Calendars screen', () => {
    renderAt('/hrms/calendars')
    expect(screen.getByText('CALENDARS')).toBeInTheDocument()
  })

  it('resolves /hrms/accrual to the Accrual screen', () => {
    renderAt('/hrms/accrual')
    expect(screen.getByText('ACCRUAL')).toBeInTheDocument()
  })

  it('redirects /my-hr to /my-hr/profile', async () => {
    renderAt('/my-hr')
    expect(await screen.findByRole('heading', { name: 'My HR' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My profile', selected: true })).toBeInTheDocument()
  })

  it('resolves /my-hr/profile to the My profile tab', () => {
    renderAt('/my-hr/profile')
    expect(screen.getByRole('heading', { name: 'My HR' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My profile', selected: true })).toBeInTheDocument()
  })

  it('resolves /my-hr/leave to the My leave tab', () => {
    renderAt('/my-hr/leave')
    expect(screen.getByRole('heading', { name: 'My HR' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My leave', selected: true })).toBeInTheDocument()
  })

  it('renders NotFound for an unmatched path instead of white-screening', () => {
    renderAt('/does-not-exist')
    expect(screen.getByText('NOT_FOUND')).toBeInTheDocument()
  })

  it('renders NotFound for an unmatched timesheets subpath', () => {
    renderAt('/timesheets/nope')
    expect(screen.getByText('NOT_FOUND')).toBeInTheDocument()
  })
})

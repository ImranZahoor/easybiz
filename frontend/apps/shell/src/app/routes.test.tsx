import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { appChildRoutes } from './routes'

// Route-resolution test: the screens are mocked to markers so this asserts which
// route each path maps to, not the screens' internals. Guards the server-menu
// contract — every `/auth/me` route must resolve to a screen, and an unmatched
// path must render NotFound (never white-screen the shell).
vi.mock('../routes/timesheets/MyTime', () => ({ MyTime: () => <div>MY_TIME</div> }))
vi.mock('../routes/timesheets/ReviewQueue', () => ({ ReviewQueue: () => <div>REVIEW_QUEUE</div> }))
vi.mock('../routes/timesheets/Projects', () => ({ Projects: () => <div>PROJECTS</div> }))
vi.mock('../routes/admin/Modules', () => ({ Modules: () => <div>MODULES</div> }))
vi.mock('../routes/users/Users', () => ({ Users: () => <div>USERS</div> }))
vi.mock('../routes/roles/Roles', () => ({ Roles: () => <div>ROLES</div> }))
vi.mock('../routes/admin/Sessions', () => ({ Sessions: () => <div>SESSIONS</div> }))
vi.mock('../routes/Home', () => ({ Home: () => <div>HOME</div> }))
vi.mock('./errorPages/NotFound', () => ({ NotFound: () => <div>NOT_FOUND</div> }))

function renderAt(path: string) {
  const router = createMemoryRouter(
    [{ path: '/', element: <Outlet />, children: appChildRoutes }],
    { initialEntries: [path] },
  )
  return render(<RouterProvider router={router} />)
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

  it('renders NotFound for an unmatched path instead of white-screening', () => {
    renderAt('/does-not-exist')
    expect(screen.getByText('NOT_FOUND')).toBeInTheDocument()
  })

  it('renders NotFound for an unmatched timesheets subpath', () => {
    renderAt('/timesheets/nope')
    expect(screen.getByText('NOT_FOUND')).toBeInTheDocument()
  })
})

import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useRouteError } from 'react-router-dom'
import { ApiError } from '@easybiz/api-client'
import { ErrorBoundary } from './ErrorBoundary'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useRouteError: vi.fn() }
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderBoundary() {
  render(
    <MemoryRouter initialEntries={['/some/page']}>
      <Routes>
        <Route path="/login" element={<div>Login page</div>} />
        <Route path="/some/page" element={<ErrorBoundary />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ErrorBoundary', () => {
  it('renders ModuleNotEnabled for a 404 module.not_enabled error', () => {
    vi.mocked(useRouteError).mockReturnValue(
      new ApiError({ status: 404, code: 'module.not_enabled', detail: "Expenses isn't turned on for Acme Corp" }),
    )

    renderBoundary()

    expect(screen.getByText("This isn't here anymore")).toBeInTheDocument()
    expect(screen.getByText("Expenses isn't turned on for Acme Corp")).toBeInTheDocument()
  })

  it('renders NotAllowed for a 403 error', () => {
    vi.mocked(useRouteError).mockReturnValue(
      new ApiError({ status: 403, code: 'permission.denied', detail: 'Not permitted' }),
    )

    renderBoundary()

    expect(screen.getByText("You don't have access to this")).toBeInTheDocument()
  })

  it('redirects to /login for a 401 error', () => {
    vi.mocked(useRouteError).mockReturnValue(
      new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' }),
    )

    renderBoundary()

    expect(screen.getByText('Login page')).toBeInTheDocument()
  })

  it('renders NotFound with the request id for any other ApiError', () => {
    vi.mocked(useRouteError).mockReturnValue(
      new ApiError({ status: 500, code: 'error', detail: 'Boom', requestId: 'req-123' }),
    )

    renderBoundary()

    expect(screen.getByText('Page not found')).toBeInTheDocument()
    expect(screen.getByText('req-123')).toBeInTheDocument()
  })

  it('renders NotFound for a non-ApiError throw', () => {
    vi.mocked(useRouteError).mockReturnValue(new Error('unexpected'))

    renderBoundary()

    expect(screen.getByText('Page not found')).toBeInTheDocument()
  })
})

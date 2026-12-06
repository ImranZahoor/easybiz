import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { TenantDetail } from './TenantDetail'
import { PlatformErrorBoundary } from './PlatformErrorBoundary'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  queryClient.clear()
})

// Real `useTenant` hook + real shared `queryClient`, a mocked `fetch`, and the route's
// `errorElement` — proves an unknown slug's 404 renders the platform error page.
function renderTenantRoute(slug: string) {
  const router = createMemoryRouter(
    [{ path: '/tenants/:slug', element: <TenantDetail />, errorElement: <PlatformErrorBoundary /> }],
    { initialEntries: [`/tenants/${slug}`] },
  )
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('TenantDetail — fetch-path error mapping', () => {
  it('renders the platform error page when GetTenant 404s for an unknown slug', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Tenant 'ghost' not found", code: 'tenant.not_found' }), {
          status: 404,
        }),
      ),
    )

    renderTenantRoute('ghost')

    expect(await screen.findByText('Page not found')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ghost' })).not.toBeInTheDocument()
  })
})

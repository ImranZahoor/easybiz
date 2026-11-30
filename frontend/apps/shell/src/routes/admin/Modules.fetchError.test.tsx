import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { ErrorBoundary } from '../../app/ErrorBoundary'
import { Modules } from './Modules'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  queryClient.clear()
})

// Real `useModules` hook + real shared `queryClient`, a mocked `fetch`, and the route's
// `errorElement` — proves the envelope->page mapping fires on the fetch path.
function renderModulesRoute() {
  const router = createMemoryRouter(
    [{ path: '/modules', element: <Modules />, errorElement: <ErrorBoundary /> }],
    { initialEntries: ['/modules'] },
  )
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Modules — fetch-path error mapping', () => {
  it('renders ModuleNotEnabled (not the empty-list state) when the list fetch rejects 404 module.not_enabled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Expenses isn't turned on", code: 'module.not_enabled' }), {
          status: 404,
        }),
      ),
    )

    renderModulesRoute()

    expect(await screen.findByText("This isn't here anymore")).toBeInTheDocument()
    expect(screen.queryByText('No modules installed')).not.toBeInTheDocument()
  })
})

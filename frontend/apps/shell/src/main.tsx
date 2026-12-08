import React, { Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@easybiz/api-client'
import { Spinner, ThemeProvider, ToastProvider } from '@easybiz/ui'
// Importing from '@easybiz/ui' above already pulls in its theme.css (see
// packages/ui/src/index.ts's own `import './theme.css'`). This local
// theme.css re-imports the same file and adds an explicit Tailwind @source
// for this app's own templates — see src/theme.css for why that's needed.
import './theme.css'
import { AuthProvider } from './auth/AuthContext'
import { appRoutes } from './app/routes'
import { resolvePlatformMode } from './platform/hostMode'

const PlatformApp = React.lazy(() => import('./platform/PlatformApp'))

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

if (resolvePlatformMode(window.location.hostname) === 'platform') {
  createRoot(rootElement).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <Suspense
              fallback={
                <div className="flex h-screen items-center justify-center">
                  <Spinner size="lg" />
                </div>
              }
            >
              <PlatformApp />
            </Suspense>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
} else {
  const router = createBrowserRouter(appRoutes)

  createRoot(rootElement).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <RouterProvider router={router} />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
}

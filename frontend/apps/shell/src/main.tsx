import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@easybiz/api-client'
import { ThemeProvider, ToastProvider } from '@easybiz/ui'
// Importing from '@easybiz/ui' above already pulls in its theme.css (see
// packages/ui/src/index.ts's own `import './theme.css'`). This local
// theme.css re-imports the same file and adds an explicit Tailwind @source
// for this app's own templates — see src/theme.css for why that's needed.
import './theme.css'
import { AppLayout } from './app/AppLayout'
import { ErrorBoundary } from './app/ErrorBoundary'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { ComingSoon } from './routes/ComingSoon'
import { DesignSystem } from './routes/DesignSystem'
import { Home } from './routes/Home'
import { Login } from './routes/Login'

const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/design-system', element: <DesignSystem /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <ErrorBoundary />,
    children: [
      { index: true, element: <Home /> },
      { path: 'timesheets/review', element: <ComingSoon title="Review queue" /> },
      { path: 'timesheets/my-time', element: <ComingSoon title="My time" /> },
      { path: 'timesheets/projects', element: <ComingSoon title="Projects" /> },
      { path: 'modules', element: <ComingSoon title="Modules" /> },
      { path: 'sessions', element: <ComingSoon title="Sessions" /> },
    ],
  },
])

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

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

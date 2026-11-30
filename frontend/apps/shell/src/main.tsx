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
import { Modules } from './routes/admin/Modules'
import { Sessions } from './routes/admin/Sessions'
import { DesignSystem } from './routes/DesignSystem'
import { Home } from './routes/Home'
import { Login } from './routes/Login'
import { MyTime } from './routes/timesheets/MyTime'
import { Projects } from './routes/timesheets/Projects'
import { ReviewQueue } from './routes/timesheets/ReviewQueue'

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
    // errorElement lives on the CHILD routes (not here) so a thrown ApiError
    // renders the matching error page inside AppLayout's content area — the
    // sidebar + topbar stay. The 401 case inside ErrorBoundary still does a
    // full redirect to /login (a top-level route), which replaces everything.
    children: [
      { index: true, element: <Home />, errorElement: <ErrorBoundary /> },
      {
        path: 'timesheets/review',
        element: <ReviewQueue />,
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'timesheets/my-time',
        element: <MyTime />,
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'timesheets/projects',
        element: <Projects />,
        errorElement: <ErrorBoundary />,
      },
      { path: 'modules', element: <Modules />, errorElement: <ErrorBoundary /> },
      { path: 'sessions', element: <Sessions />, errorElement: <ErrorBoundary /> },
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

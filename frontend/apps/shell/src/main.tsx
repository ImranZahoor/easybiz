import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@easybiz/api-client'
import { ThemeProvider, ToastProvider } from '@easybiz/ui'
// Importing from '@easybiz/ui' above already pulls in its theme.css (see
// packages/ui/src/index.ts's own `import './theme.css'`). This local
// theme.css re-imports the same file and adds an explicit Tailwind @source
// for this app's own templates — see src/theme.css for why that's needed.
import './theme.css'
import { AuthProvider } from './auth/AuthContext'
import { DesignSystem } from './routes/DesignSystem'
import { Login } from './routes/Login'

const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/design-system" replace /> },
  { path: '/login', element: <Login /> },
  { path: '/design-system', element: <DesignSystem /> },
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

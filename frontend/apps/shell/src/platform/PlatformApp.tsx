import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { PlatformAuthProvider } from './PlatformAuthContext'
import { platformRoutes } from './routes'

const router = createBrowserRouter(platformRoutes)

/** The platform console's root: the platform auth context + its router. */
export default function PlatformApp() {
  return (
    <PlatformAuthProvider>
      <RouterProvider router={router} />
    </PlatformAuthProvider>
  )
}

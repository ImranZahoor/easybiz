import { useNavigate } from 'react-router-dom'
import { Alert, Button, EmptyState } from '@easybiz/ui'

export interface NotFoundProps {
  title?: string
  description?: string
  /** Shown in an Alert when present, so a support request can reference it. */
  requestId?: string | null
}

/**
 * Catch-all error page: a true 404, or any other unhandled error (unexpected
 * status, a thrown non-`ApiError`). Shows the request id when the backend
 * provided one, for support correlation.
 */
export function NotFound({ title = 'Page not found', description, requestId }: NotFoundProps) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4">
        <EmptyState
          title={title}
          description={description ?? "The page you're looking for doesn't exist or moved."}
          action={
            <Button variant="secondary" onClick={() => navigate('/')}>
              Back to home
            </Button>
          }
        />
        {requestId && (
          <Alert variant="info" title="Request ID">
            {requestId}
          </Alert>
        )}
      </div>
    </div>
  )
}

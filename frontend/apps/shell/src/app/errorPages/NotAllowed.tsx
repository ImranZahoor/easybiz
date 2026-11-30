import { useNavigate } from 'react-router-dom'
import { Button, EmptyState } from '@easybiz/ui'

export interface NotAllowedProps {
  description?: string
}

/** 403 — the user is authenticated but lacks the permission for this page. */
export function NotAllowed({ description }: NotAllowedProps) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <EmptyState
        title="You don't have access to this"
        description={description ?? "Your account doesn't have permission to view this page."}
        action={
          <Button variant="secondary" onClick={() => navigate('/')}>
            Back to home
          </Button>
        }
      />
    </div>
  )
}

import { useNavigate } from 'react-router-dom'
import { Button, EmptyState } from '@easybiz/ui'

export interface ModuleNotEnabledProps {
  description?: string
}

/** 404 `module.not_enabled` — the module backing this route isn't turned on for the tenant. */
export function ModuleNotEnabled({ description }: ModuleNotEnabledProps) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <EmptyState
        title="This isn't here anymore"
        description={description ?? "This module isn't turned on for your company."}
        action={
          <Button variant="secondary" onClick={() => navigate('/')}>
            Back to home
          </Button>
        }
      />
    </div>
  )
}

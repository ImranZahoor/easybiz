import { EmptyState } from '@easybiz/ui'

export interface ComingSoonProps {
  title: string
}

/**
 * Placeholder for a screen route that a later task builds (Review queue, My
 * time, Projects, Modules, Sessions). Lets nav land somewhere real instead of
 * a blank page; each gets replaced wholesale by its owning task.
 */
export function ComingSoon({ title }: ComingSoonProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <EmptyState title={title} description="This screen is coming soon." />
    </div>
  )
}

import type { ReactNode } from 'react'
import { cn } from '../../cn'

export interface EmptyStateProps {
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

/** Empty-content placeholder — centered title/description/action inside a dashed border. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line p-6 text-center',
        className,
      )}
    >
      <p className="text-body-strong font-semibold text-ink">{title}</p>
      {description && <p className="text-small text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

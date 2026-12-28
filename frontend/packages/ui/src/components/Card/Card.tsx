import type { ReactNode } from 'react'
import { cn } from '../../cn'

export interface CardProps {
  /** Optional heading rendered at the top of the card. */
  title?: string
  /** Optional control rendered on the right of the header row (e.g. an Edit button). */
  action?: ReactNode
  children: ReactNode
  className?: string
}

/** A bordered, padded section — the house container for a titled block of content. */
export function Card({ title, action, children, className }: CardProps) {
  return (
    <section className={cn('flex flex-col gap-4 rounded-lg border border-line bg-surface p-6', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h2 className="text-panel-title font-bold text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

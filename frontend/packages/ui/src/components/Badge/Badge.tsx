import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../cn'

export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'className'> {
  children: ReactNode
  className?: string
}

/** Small neutral count pill — used standalone and inside PageHeader/Tabs. */
export function Badge({ children, className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-surface-subtle px-2 py-0.5 text-small font-medium text-ink-soft',
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}

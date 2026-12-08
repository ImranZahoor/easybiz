import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../cn'

export type BadgeVariant = 'neutral' | 'accent' | 'warn' | 'success' | 'error'

export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'className'> {
  /** Colour intent — `neutral` (default) is the count pill; the rest tint border/bg/ink. */
  variant?: BadgeVariant
  children: ReactNode
  className?: string
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-subtle text-ink-soft',
  accent: 'border border-accent-line bg-accent-tint text-accent-ink',
  warn: 'border border-warn bg-warn-tint text-warn-ink',
  success: 'border border-success bg-success-tint text-success-ink',
  error: 'border border-error bg-error-tint text-error-ink',
}

/** Small rounded pill — a neutral count by default, or a tinted status/label chip via `variant`. */
export function Badge({ variant = 'neutral', children, className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-2 py-0.5 text-small font-medium',
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}

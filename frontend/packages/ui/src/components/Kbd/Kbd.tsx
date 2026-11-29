import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../cn'

export interface KbdProps extends Omit<HTMLAttributes<HTMLElement>, 'className'> {
  children: ReactNode
  className?: string
}

/** Keycap chip, e.g. `Esc`, `Ctrl Enter`, `Ctrl K`. Mono type on a subtle bordered pill. */
export function Kbd({ children, className, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center rounded-sm border border-line-strong bg-surface-subtle px-1.5 py-0.5 font-mono text-key text-ink-soft',
        className,
      )}
      {...props}
    >
      {children}
    </kbd>
  )
}

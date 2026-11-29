import type { ReactNode } from 'react'
import { cn } from '../../cn'

export type AlertVariant = 'info' | 'warn'

export interface AlertProps {
  variant?: AlertVariant
  title?: string
  children: ReactNode
  className?: string
}

const variantClasses: Record<AlertVariant, string> = {
  info: 'border border-accent-line bg-accent-wash text-ink',
  warn: 'border border-warn bg-warn-tint text-warn-ink',
}

/** `role="status"` (polite) for info, `role="alert"` (assertive) only for warn — info shouldn't interrupt. */
const variantRole: Record<AlertVariant, 'status' | 'alert'> = {
  info: 'status',
  warn: 'alert',
}

/** Inline banner. Info = accent border + accent-wash. Warn = bold title + warn-tint. */
export function Alert({ variant = 'info', title, children, className }: AlertProps) {
  return (
    <div
      role={variantRole[variant]}
      className={cn('rounded-md p-3 text-body', variantClasses[variant], className)}
    >
      {title && <p className="font-bold">{title}</p>}
      <div>{children}</div>
    </div>
  )
}

import type { ReactNode } from 'react'
import { cn } from '../../cn'

export interface FieldProps {
  label: string
  htmlFor?: string
  /** Muted help text — hidden whenever `error` is set. */
  help?: string
  /** Warn-colored, actionable error text — takes priority over `help`. */
  error?: string
  children: ReactNode
  className?: string
}

/** Label + control slot + help (muted) or error (warn) — the standard form-field wrapper. */
export function Field({ label, htmlFor, help, error, children, className }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-label font-bold uppercase text-ink-soft">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-small text-warn">
          {error}
        </p>
      ) : help ? (
        <p className="text-small text-muted">{help}</p>
      ) : null}
    </div>
  )
}

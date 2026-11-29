import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'
import { cn } from '../../cn'

export interface FieldProps {
  label: string
  /** Explicit id for the control. When omitted, Field generates one and injects it into the child. */
  htmlFor?: string
  /** Muted help text — hidden whenever `error` is set. */
  help?: string
  /** Warn-colored, actionable error text — takes priority over `help`. */
  error?: string
  children: ReactNode
  className?: string
}

/** Props Field injects into its single child control for label/description/validity wiring. */
interface InjectedControlProps {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** Label + control slot + help (muted) or error (warn) — the standard form-field wrapper. */
export function Field({ label, htmlFor, help, error, children, className }: FieldProps) {
  const generatedId = useId()
  const describedById = useId()

  const child = Children.only(children)
  // A caller-supplied id (on the child, or via htmlFor) always wins over the generated one.
  const childId =
    isValidElement<InjectedControlProps>(child) && child.props.id ? child.props.id : undefined
  const controlId = childId ?? htmlFor ?? generatedId

  const hasMessage = Boolean(error) || Boolean(help)

  const control = isValidElement<InjectedControlProps>(child)
    ? cloneElement(child as ReactElement<InjectedControlProps>, {
        id: controlId,
        'aria-describedby': hasMessage ? describedById : child.props['aria-describedby'],
        'aria-invalid': error ? true : child.props['aria-invalid'],
      })
    : child

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={controlId} className="text-label font-bold uppercase text-ink-soft">
        {label}
      </label>
      {control}
      {error ? (
        <p id={describedById} role="alert" className="text-small text-warn">
          {error}
        </p>
      ) : help ? (
        <p id={describedById} className="text-small text-muted">
          {help}
        </p>
      ) : null}
    </div>
  )
}

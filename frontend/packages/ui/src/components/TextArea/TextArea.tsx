import { forwardRef, useId, useState, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../cn'

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> {
  /** Error state — paints the border/counter warn and sets aria-invalid. */
  invalid?: boolean
  /** Warn-colored, actionable error text rendered below the counter. */
  error?: string
  className?: string
}

/** Multiline input with a char counter (n/max) and an error state, token-styled like Input. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { invalid = false, error, maxLength, value, defaultValue, onChange, className, id, ...props },
  ref,
) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  // Track length locally too, so the counter works for uncontrolled usage (no `value`/`onChange`).
  const [localValue, setLocalValue] = useState(defaultValue ?? '')
  const length = (value ?? localValue)?.toString().length ?? 0
  const overLimit = typeof maxLength === 'number' && length > maxLength
  const isInvalid = invalid || Boolean(error)

  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={ref}
        id={resolvedId}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        aria-invalid={isInvalid || undefined}
        onChange={(e) => {
          setLocalValue(e.target.value)
          onChange?.(e)
        }}
        className={cn(
          'min-h-20 w-full rounded-md border bg-surface px-3 py-2 text-body text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent-line disabled:cursor-not-allowed disabled:opacity-60',
          isInvalid ? 'border-warn' : 'border-line',
          className,
        )}
        {...props}
      />
      <div className="flex items-center justify-between gap-2">
        {error ? (
          <p role="alert" className="text-small text-warn">
            {error}
          </p>
        ) : (
          <span />
        )}
        {typeof maxLength === 'number' && (
          <span className={cn('text-small', overLimit ? 'text-warn' : 'text-muted')}>
            {length}/{maxLength}
          </span>
        )}
      </div>
    </div>
  )
})

import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../cn'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> {
  /** Error state — paints the border warn and sets aria-invalid. Pair with Field's `error` text. */
  invalid?: boolean
  className?: string
}

/** Text input at control-md height, reading the accent focus ring and warn invalid state from tokens. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid = false, className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'h-[var(--size-control-md)] w-full rounded-md border bg-surface px-3 text-body text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent-line disabled:cursor-not-allowed disabled:opacity-60',
        invalid ? 'border-warn' : 'border-line',
        className,
      )}
      {...props}
    />
  )
})

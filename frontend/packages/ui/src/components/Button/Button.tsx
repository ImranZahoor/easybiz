import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../cn'
import { Kbd } from '../Kbd/Kbd'
import { Spinner } from '../Spinner/Spinner'

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'accent-outline'
  | 'danger-link'
  | 'danger-outline'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a Spinner in place of a leading icon and disables the button. */
  loading?: boolean
  /** Rendered as a trailing Kbd chip, e.g. "N" for "Add user". Hidden while loading. */
  shortcut?: string
  className?: string
}

// Hovers use the `enabled:` variant so a disabled button never highlights as if interactive —
// combined with `disabled:opacity-50` below, disabled reads clearly inert.
const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent enabled:hover:bg-accent-ink',
  secondary: 'border border-line bg-surface text-ink enabled:hover:bg-surface-subtle',
  ghost: 'bg-transparent text-ink enabled:hover:bg-surface-subtle',
  danger: 'bg-warn text-on-ink enabled:hover:bg-warn-ink',
  'accent-outline': 'border border-accent-line bg-surface text-accent enabled:hover:bg-accent-tint',
  'danger-link': 'bg-transparent text-warn enabled:hover:bg-warn-tint',
  'danger-outline': 'border border-line bg-surface text-warn enabled:hover:bg-warn-tint',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-[var(--size-control-sm)] px-3 text-small',
  md: 'h-[var(--size-control-md)] px-4 text-body',
  lg: 'h-[var(--size-control-lg)] px-5 text-body',
}

/**
 * Variants: primary (accent fill), secondary (neutral bordered), ghost (transparent), danger (warn fill),
 * accent-outline (accent border/text), danger-link (warn text, no fill), danger-outline (neutral
 * border + warn text).
 * Sizes read the control-sm/md/lg height tokens. Optional trailing Kbd shortcut; optional loading spinner.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  shortcut,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {loading && <Spinner size="sm" label="Loading" />}
      <span>{children}</span>
      {shortcut && !loading && <Kbd>{shortcut}</Kbd>}
    </button>
  )
}

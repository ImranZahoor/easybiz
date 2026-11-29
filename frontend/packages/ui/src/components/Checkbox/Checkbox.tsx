import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import * as RadixCheckbox from '@radix-ui/react-checkbox'
import { cn } from '../../cn'

export interface CheckboxProps extends Omit<ComponentPropsWithoutRef<typeof RadixCheckbox.Root>, 'className'> {
  /** Visible label, wired to the checkbox via `id`/`htmlFor` so clicking the text toggles it too. */
  label?: ReactNode
  className?: string
}

/** Radix Checkbox with token-styled box + accent checked state. */
export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(function Checkbox(
  { label, id, className, ...props },
  ref,
) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  return (
    <span className="inline-flex items-center gap-2">
      <RadixCheckbox.Root
        ref={ref}
        id={resolvedId}
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-surface data-[state=checked]:border-accent data-[state=checked]:bg-accent',
          className,
        )}
        {...props}
      >
        <RadixCheckbox.Indicator className="text-on-accent">
          <svg viewBox="0 0 16 16" width="10" height="10" fill="none" aria-hidden="true">
            <path
              d="M3 8.5L6.2 11.5L13 4.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      {label && (
        <label htmlFor={resolvedId} className="text-body text-ink">
          {label}
        </label>
      )}
    </span>
  )
})

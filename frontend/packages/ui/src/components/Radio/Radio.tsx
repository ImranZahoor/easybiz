import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import * as RadixRadioGroup from '@radix-ui/react-radio-group'
import { cn } from '../../cn'

export interface RadioGroupProps extends Omit<ComponentPropsWithoutRef<typeof RadixRadioGroup.Root>, 'className'> {
  className?: string
}

/** Radix RadioGroup root — lays out items in a column. */
export const RadioGroup = forwardRef<HTMLDivElement, RadioGroupProps>(function RadioGroup(
  { className, ...props },
  ref,
) {
  return <RadixRadioGroup.Root ref={ref} className={cn('flex flex-col gap-2', className)} {...props} />
})

export interface RadioGroupItemProps
  extends Omit<ComponentPropsWithoutRef<typeof RadixRadioGroup.Item>, 'className'> {
  label: ReactNode
  className?: string
}

/** Single radio option: token-styled dot + label, wired via `id`/`htmlFor`. */
export const RadioGroupItem = forwardRef<HTMLButtonElement, RadioGroupItemProps>(function RadioGroupItem(
  { label, id, className, ...props },
  ref,
) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  return (
    <span className="inline-flex items-center gap-2">
      <RadixRadioGroup.Item
        ref={ref}
        id={resolvedId}
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface data-[state=checked]:border-accent',
          className,
        )}
        {...props}
      >
        <RadixRadioGroup.Indicator className="h-2 w-2 rounded-full bg-accent" />
      </RadixRadioGroup.Item>
      {label && (
        <label htmlFor={resolvedId} className="text-body text-ink">
          {label}
        </label>
      )}
    </span>
  )
})

import type { KeyboardEvent } from 'react'
import * as RadixRadioGroup from '@radix-ui/react-radio-group'
import { cn } from '../../cn'

export interface ChoiceOption {
  value: string
  label: string
}

export interface ChoiceProps {
  options: ChoiceOption[]
  value: string
  onChange: (value: string) => void
  'aria-label'?: string
  className?: string
}

/**
 * Segmented single-select built on Radix RadioGroup. Follows the ARIA radiogroup
 * "selection follows focus" pattern: arrow keys move the selection (and focus) with
 * wrap-around at the ends.
 */
export function Choice({ options, value, onChange, className, ...aria }: ChoiceProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    if (!forward && !backward) return
    event.preventDefault()
    const current = options.findIndex((option) => option.value === value)
    const base = current === -1 ? 0 : current
    const next = forward
      ? (base + 1) % options.length
      : (base - 1 + options.length) % options.length
    const nextOption = options[next]
    if (nextOption) onChange(nextOption.value)
  }

  return (
    <RadixRadioGroup.Root
      value={value}
      onValueChange={onChange}
      onKeyDown={handleKeyDown}
      aria-label={aria['aria-label']}
      className={cn('inline-flex rounded-md border border-line bg-surface-subtle p-0.5', className)}
    >
      {options.map((option) => (
        <RadixRadioGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            'rounded-sm px-3 py-1 text-small font-medium text-ink-soft outline-none focus-visible:ring-2 focus-visible:ring-accent-line data-[state=checked]:bg-surface data-[state=checked]:text-ink data-[state=checked]:shadow-overlay',
          )}
        >
          {option.label}
        </RadixRadioGroup.Item>
      ))}
    </RadixRadioGroup.Root>
  )
}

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

/** Segmented single-select built on Radix RadioGroup — roving-focus arrow-key navigation included. */
export function Choice({ options, value, onChange, className, ...aria }: ChoiceProps) {
  return (
    <RadixRadioGroup.Root
      value={value}
      onValueChange={onChange}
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

import { useId } from 'react'
import * as RadixPopover from '@radix-ui/react-popover'
import { cn } from '../../cn'
import { Checkbox } from '../Checkbox/Checkbox'

export interface MultiSelectOption {
  value: string
  label: string
}

export interface MultiSelectProps {
  options: MultiSelectOption[]
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  id?: string
  'aria-label'?: string
  className?: string
}

/** Popover-housed checkbox list. Trigger reads "n of m selected"; a Clear button empties the selection. */
export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  id,
  className,
  ...aria
}: MultiSelectProps) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId

  function toggle(optionValue: string) {
    if (value.includes(optionValue)) {
      onChange(value.filter((v) => v !== optionValue))
    } else {
      onChange([...value, optionValue])
    }
  }

  const summary = value.length === 0 ? placeholder : `${value.length} of ${options.length} selected`

  return (
    <RadixPopover.Root>
      <RadixPopover.Trigger
        id={resolvedId}
        aria-label={aria['aria-label']}
        className={cn(
          'flex h-[var(--size-control-md)] w-full items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 text-body focus:outline-none focus:ring-2 focus:ring-accent-line',
          value.length === 0 ? 'text-muted' : 'text-ink',
          className,
        )}
      >
        <span>{summary}</span>
        <svg viewBox="0 0 16 16" width="10" height="10" fill="none" aria-hidden="true">
          <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          sideOffset={4}
          align="start"
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[12rem] rounded-md border border-line bg-surface p-1 shadow-overlay"
        >
          <div className="flex flex-col">
            {options.map((option) => {
              const optionId = `${resolvedId}-${option.value}`
              return (
                <label
                  key={option.value}
                  htmlFor={optionId}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-body text-ink hover:bg-surface-subtle"
                >
                  <Checkbox
                    id={optionId}
                    checked={value.includes(option.value)}
                    onCheckedChange={() => toggle(option.value)}
                  />
                  {option.label}
                </label>
              )
            })}
          </div>
          <div className="mt-1 flex justify-end border-t border-line pt-1">
            <button
              type="button"
              onClick={() => onChange([])}
              className="rounded-sm px-2 py-1 text-small text-muted hover:bg-surface-subtle hover:text-ink"
            >
              Clear
            </button>
          </div>
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  )
}

import * as RadixSelect from '@radix-ui/react-select'
import * as RadixPopover from '@radix-ui/react-popover'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../cn'
import { Input } from '../Input/Input'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps {
  options: SelectOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  id?: string
  'aria-label'?: string
  className?: string
}

/** Option count above which Select swaps to the searchable combobox path. */
const SEARCH_THRESHOLD = 8

const TRIGGER_CLASSNAME =
  'flex h-[var(--size-control-md)] w-full items-center justify-between gap-2 overflow-hidden rounded-md border border-line bg-surface px-3 text-left text-body text-ink focus:outline-none focus:ring-2 focus:ring-accent-line disabled:cursor-not-allowed disabled:opacity-60 data-[placeholder]:text-muted'

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" width="10" height="10" fill="none" aria-hidden="true">
      <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" width="10" height="10" fill="none" aria-hidden="true">
      <path d="M3 8.5L6.2 11.5L13 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Radix Select for short lists (no search needed); a searchable popover combobox for long
 * ones. Both paths expose the same a11y surface: a `role="combobox"` trigger named by
 * `aria-label`, and `role="option"` items labeled by their text.
 */
export function Select({
  options,
  value,
  onValueChange,
  placeholder = 'Select…',
  disabled,
  id,
  className,
  ...aria
}: SelectProps) {
  if (options.length > SEARCH_THRESHOLD) {
    return (
      <SearchableSelect
        options={options}
        value={value}
        onValueChange={onValueChange}
        placeholder={placeholder}
        disabled={disabled}
        id={id}
        className={className}
        aria-label={aria['aria-label']}
      />
    )
  }

  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <RadixSelect.Trigger
        id={id}
        aria-label={aria['aria-label']}
        className={cn(TRIGGER_CLASSNAME, className)}
      >
        <span className="min-w-0 flex-1 truncate text-left">
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon className="shrink-0">
          <ChevronIcon />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          className="z-50 overflow-hidden rounded-md border border-line bg-surface shadow-overlay"
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-body text-ink outline-none data-[highlighted]:bg-accent-wash data-[state=checked]:text-accent-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60"
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator>
                  <CheckIcon />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  )
}

interface SearchableSelectProps {
  options: SelectOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder: string
  disabled?: boolean
  id?: string
  className?: string
  'aria-label'?: string
}

/**
 * Popover-housed search input + fixed-height listbox for long option lists. Structurally
 * modeled on MultiSelect, but single-select: clicking or Enter-ing an option selects it and
 * closes the popover.
 */
function SearchableSelect({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  id,
  className,
  ...aria
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const optionRefs = useRef<Array<HTMLDivElement | null>>([])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return options
    return options.filter((option) => option.label.toLowerCase().includes(needle))
  }, [options, query])

  const selected = options.find((option) => option.value === value)

  function handleOpenChange(next: boolean) {
    if (next) {
      setQuery('')
      setActiveIndex(0)
    }
    setOpen(next)
  }

  function select(option: SelectOption) {
    if (option.disabled) return
    onValueChange(option.value)
    setOpen(false)
  }

  function moveActive(delta: number) {
    setActiveIndex((current) => {
      const next = Math.max(0, Math.min(filtered.length - 1, current + delta))
      optionRefs.current[next]?.scrollIntoView({ block: 'nearest' })
      return next
    })
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveActive(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveActive(-1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const option = filtered[activeIndex]
      if (option) select(option)
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <RadixPopover.Root open={open} onOpenChange={handleOpenChange}>
      <RadixPopover.Trigger
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={aria['aria-label']}
        disabled={disabled}
        className={cn(TRIGGER_CLASSNAME, className)}
      >
        <span className={cn('min-w-0 flex-1 truncate text-left', selected ? 'text-ink' : 'text-muted')}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="shrink-0">
          <ChevronIcon />
        </span>
      </RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          sideOffset={4}
          align="start"
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[12rem] rounded-md border border-line bg-surface p-1 shadow-overlay"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            inputRef.current?.focus()
          }}
        >
          <Input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search…"
            aria-label="Filter options"
            className="mb-1 h-[var(--size-control-sm)]"
          />
          <div role="listbox" aria-label={aria['aria-label']} className="max-h-[260px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-2 py-1.5 text-body text-muted">No matches</div>
            ) : (
              filtered.map((option, index) => {
                const isSelected = option.value === value
                return (
                  <div
                    key={option.value}
                    ref={(el) => {
                      optionRefs.current[index] = el
                    }}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => select(option)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-body text-ink',
                      index === activeIndex && 'bg-accent-wash',
                      isSelected && 'text-accent-ink',
                      option.disabled && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    <span>{option.label}</span>
                    {isSelected ? <CheckIcon /> : null}
                  </div>
                )
              })
            )}
          </div>
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  )
}

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../cn'

export interface TagInputProps {
  value: string[]
  onChange: (value: string[]) => void
  suggestions?: string[]
  placeholder?: string
  id?: string
  'aria-label'?: string
  className?: string
}

/**
 * Chip/token combobox with an autocomplete dropdown. Type to search; Enter adds the typed text
 * (or the highlighted suggestion) as a chip; Backspace on an empty input removes the last chip.
 */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder = 'Type to search',
  id,
  className,
  ...aria
}: TagInputProps) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  const listboxId = `${resolvedId}-listbox`
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = suggestions.filter(
    (s) => s.toLowerCase().includes(query.toLowerCase()) && !value.includes(s),
  )
  const open = query.length > 0 && filtered.length > 0

  function addTag(raw: string) {
    const tag = raw.trim()
    if (!tag || value.includes(tag)) return
    onChange([...value, tag])
    setQuery('')
    setHighlighted(0)
  }

  function removeTag(tag: string) {
    onChange(value.filter((t) => t !== tag))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (open && filtered[highlighted] !== undefined) {
        addTag(filtered[highlighted])
      } else {
        addTag(query)
      }
      return
    }
    if (event.key === 'Backspace' && query === '' && value.length > 0) {
      removeTag(value[value.length - 1] as string)
      return
    }
    if (event.key === 'ArrowDown' && open) {
      event.preventDefault()
      setHighlighted((i) => (i + 1) % filtered.length)
      return
    }
    if (event.key === 'ArrowUp' && open) {
      event.preventDefault()
      setHighlighted((i) => (i - 1 + filtered.length) % filtered.length)
    }
  }

  return (
    <div className={cn('relative', className)}>
      <div
        className="flex min-h-[var(--size-control-md)] w-full flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 focus-within:ring-2 focus-within:ring-accent-line"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-accent-tint px-2 py-0.5 text-small text-accent-ink"
          >
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => removeTag(tag)}
              className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-accent-ink hover:bg-accent-line"
            >
              <svg viewBox="0 0 16 16" width="8" height="8" fill="none" aria-hidden="true">
                <path d="M3 3L13 13M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={resolvedId}
          role="combobox"
          aria-label={aria['aria-label']}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && filtered[highlighted] ? `${listboxId}-${highlighted}` : undefined}
          aria-autocomplete="list"
          value={query}
          placeholder={value.length === 0 ? placeholder : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setHighlighted(0)
          }}
          onKeyDown={handleKeyDown}
          className="min-w-[6rem] flex-1 bg-transparent text-body text-ink outline-none placeholder:text-muted"
        />
      </div>
      {open && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-line bg-surface p-1 shadow-overlay"
        >
          {filtered.map((item, index) => (
            <li
              key={item}
              id={`${listboxId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
              onMouseEnter={() => setHighlighted(index)}
              onClick={() => addTag(item)}
              className={cn(
                'cursor-pointer rounded-sm px-2 py-1.5 text-body text-ink',
                index === highlighted ? 'bg-accent-wash' : 'hover:bg-surface-subtle',
              )}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

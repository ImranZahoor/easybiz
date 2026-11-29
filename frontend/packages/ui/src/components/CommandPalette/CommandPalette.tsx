import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import * as VisuallyHidden from '@radix-ui/react-visually-hidden'
import { cn } from '../../cn'
import { Kbd } from '../Kbd/Kbd'

export interface CommandItem {
  id: string
  label: string
  shortcut?: string
  onSelect: () => void
}

export interface CommandSection {
  heading: string
  items: CommandItem[]
}

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sections: CommandSection[]
  placeholder?: string
}

/**
 * ⌘K command overlay (Radix Dialog as the modal shell): a search box filters items grouped
 * into sections (e.g. ACTIONS / GO TO). `↑↓` moves the selection, `Enter` runs the highlighted
 * item, `Esc` closes.
 */
export function CommandPalette({ open, onOpenChange, sections, placeholder = 'Type a command or search…' }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listboxId = useId()

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sections
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.label.toLowerCase().includes(q)),
      }))
      .filter((section) => section.items.length > 0)
  }, [query, sections])

  const flatItems = useMemo(() => filteredSections.flatMap((section) => section.items), [filteredSections])

  useEffect(() => {
    setIndex(0)
  }, [query, open])

  function runHighlighted() {
    const item = flatItems[index]
    if (!item) return
    item.onSelect()
    onOpenChange(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (flatItems.length > 0) setIndex((i) => (i + 1) % flatItems.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (flatItems.length > 0) setIndex((i) => (i - 1 + flatItems.length) % flatItems.length)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      runHighlighted()
    }
  }

  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('')
        onOpenChange(next)
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <RadixDialog.Content
          className="fixed left-1/2 top-[18%] z-50 w-full max-w-lg -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-surface shadow-overlay focus:outline-none"
          onOpenAutoFocus={(event) => {
            // Radix would otherwise focus the Content div itself; focus the search input instead.
            event.preventDefault()
          }}
        >
          <VisuallyHidden.Root asChild>
            <RadixDialog.Title>Command palette</RadixDialog.Title>
          </VisuallyHidden.Root>
          <div className="border-b border-line p-3">
            <input
              autoFocus
              role="combobox"
              aria-label="Search commands"
              aria-expanded={flatItems.length > 0}
              aria-controls={listboxId}
              aria-activedescendant={flatItems[index] ? `${listboxId}-${index}` : undefined}
              placeholder={placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full bg-transparent text-body text-ink outline-none placeholder:text-muted"
            />
          </div>
          <div id={listboxId} role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-2">
            {filteredSections.map((section) => (
              <div key={section.heading} className="mb-2">
                <p className="px-2 py-1 text-label font-bold uppercase text-muted">{section.heading}</p>
                {section.items.map((item) => {
                  const flatIndex = flatItems.indexOf(item)
                  const selected = flatIndex === index
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-${flatIndex}`}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setIndex(flatIndex)}
                      onClick={runHighlighted}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-body text-ink',
                        selected ? 'bg-accent-wash' : 'hover:bg-surface-subtle',
                      )}
                    >
                      <span>{item.label}</span>
                      {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                    </div>
                  )
                })}
              </div>
            ))}
            {flatItems.length === 0 && <p className="px-2 py-4 text-center text-small text-muted">No matches</p>}
          </div>
          <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-small text-muted">
            <span className="inline-flex items-center gap-1">
              <Kbd>↑↓</Kbd> move
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd> run
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Esc</Kbd> close
            </span>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

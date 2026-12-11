import { useState } from 'react'
import { cn } from '../../cn'
import { Calendar } from '../Calendar/Calendar'
import { Popover } from '../Popover/Popover'

export interface DateFieldProps {
  value: Date | null
  onChange: (date: Date | null) => void
  placeholder?: string
  id?: string
  'aria-label'?: string
  min?: Date
  max?: Date
  disabled?: boolean
  /** Shows an hour/minute control in the Calendar and formats the trigger with time. Default false. */
  showTime?: boolean
  className?: string
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function isOutOfRange(date: Date, min?: Date, max?: Date): boolean {
  const day = startOfDay(date).getTime()
  if (min && day < startOfDay(min).getTime()) return true
  if (max && day > startOfDay(max).getTime()) return true
  return false
}

/** "Mon 23 Nov" within the current year, "23 Nov 2026" once the year isn't obvious. */
function formatDate(date: Date): string {
  if (date.getFullYear() === new Date().getFullYear()) {
    const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(
      date,
    )
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    return `${part('weekday')} ${part('day')} ${part('month')}`
  }
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

/** "23 Nov 2026, 14:30" — always carries the year, since the time makes the label long either way. */
function formatDateTime(date: Date): string {
  const datePart = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
  const timePart = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(
    date,
  )
  return `${datePart}, ${timePart}`
}

function CalendarGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path d="M3.5 3h9v10h-9Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M3.5 6h9M6 2v2M10 2v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Text-trigger button showing the formatted date, opening a Popover with a single-date
 * Calendar — the same pairing as the design-system showcase's `CalendarSection`, packaged as
 * a reusable form field. A trailing "Clear date" button appears once a value is set so callers
 * can get back to `null`.
 */
export function DateField({
  value,
  onChange,
  placeholder = 'Select date',
  id,
  'aria-label': ariaLabel,
  min,
  max,
  disabled,
  showTime = false,
  className,
}: DateFieldProps) {
  const [open, setOpen] = useState(false)

  function handleSelect(next: Date) {
    if (isOutOfRange(next, min, max)) return
    onChange(next)
    // With `showTime`, the popover stays open so the user can also set the time; the "Done"
    // button closes it. Date-only keeps closing on select, as before.
    if (!showTime) setOpen(false)
  }

  return (
    <div className={cn('inline-flex w-full items-center gap-1', className)}>
      <Popover
        open={open}
        onOpenChange={disabled ? undefined : setOpen}
        trigger={
          <button
            type="button"
            id={id}
            aria-label={ariaLabel}
            disabled={disabled}
            className={cn(
              'flex h-[var(--size-control-md)] w-full flex-1 items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 text-body text-ink focus:outline-none focus:ring-2 focus:ring-accent-line disabled:cursor-not-allowed disabled:opacity-60',
              !value && 'text-muted',
            )}
          >
            <span>{value ? (showTime ? formatDateTime(value) : formatDate(value)) : placeholder}</span>
            <CalendarGlyph />
          </button>
        }
      >
        <div className="flex flex-col gap-2">
          <Calendar mode="date" value={value} onChange={(next) => handleSelect(next as Date)} time={showTime} />
          {showTime && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="self-end rounded-md border border-line px-3 py-1 text-small text-ink hover:bg-surface-subtle"
            >
              Done
            </button>
          )}
        </div>
      </Popover>
      {value && !disabled && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange(null)}
          className="flex h-[var(--size-control-md)] w-[var(--size-control-md)] shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-surface-subtle"
        >
          ×
        </button>
      )}
    </div>
  )
}

import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../cn'

export interface DateRange {
  start: Date
  end: Date
}

export interface CalendarProps {
  mode?: 'date' | 'range'
  value: Date | DateRange | null
  onChange: (value: Date | DateRange) => void
  /** The month to display; defaults to the current month. */
  month?: Date
  /** Overrides "today" for the quick-range chips and the today-highlight — mainly for tests. */
  today?: Date
  className?: string
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Monday-start week containing `date`. */
function weekRange(date: Date): DateRange {
  const day = date.getDay() // 0 = Sun
  const mondayOffset = day === 0 ? -6 : 1 - day
  const start = startOfDay(date)
  start.setDate(start.getDate() + mondayOffset)
  const end = startOfDay(start)
  end.setDate(end.getDate() + 6)
  return { start, end }
}

function buildMonthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const firstWeekday = first.getDay() === 0 ? 6 : first.getDay() - 1 // Monday-start offset
  const gridStart = new Date(first)
  gridStart.setDate(first.getDate() - firstWeekday)
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart)
    d.setDate(gridStart.getDate() + i)
    return d
  })
}

function isInRange(date: Date, range: DateRange): boolean {
  return date.getTime() >= startOfDay(range.start).getTime() && date.getTime() <= startOfDay(range.end).getTime()
}

/**
 * Date + week-range picker. In `range` mode, quick-range chips (Today / This week / Last week)
 * select a full Mon–Sun (or single-day) range in one click.
 */
export function Calendar({ mode = 'date', value, onChange, month, today: todayOverride, className }: CalendarProps) {
  const today = startOfDay(todayOverride ?? new Date())
  const displayMonth = month ?? today
  const days = useMemo(() => buildMonthGrid(displayMonth), [displayMonth])
  const dayRefs = useRef<Array<HTMLButtonElement | null>>([])

  // Roving tabindex (ARIA grid date-picker pattern): exactly one day cell is in the tab
  // order at a time. Default it to the selected day if visible, else today, else the first
  // cell of the grid.
  const defaultActiveIndex = useMemo(() => {
    const selectedDate = value && 'start' in value ? value.start : value instanceof Date ? value : null
    if (selectedDate) {
      const index = days.findIndex((d) => isSameDay(d, selectedDate))
      if (index !== -1) return index
    }
    const todayIndex = days.findIndex((d) => isSameDay(d, today))
    return todayIndex !== -1 ? todayIndex : 0
    // Recomputed only when the grid itself changes — the active cell then moves with the
    // keyboard independently of further selection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days])
  const [activeIndex, setActiveIndex] = useState(defaultActiveIndex)
  const resolvedActiveIndex = activeIndex >= 0 && activeIndex < days.length ? activeIndex : defaultActiveIndex

  function moveActiveTo(nextIndex: number) {
    const clamped = Math.max(0, Math.min(days.length - 1, nextIndex))
    setActiveIndex(clamped)
    dayRefs.current[clamped]?.focus()
  }

  function handleGridKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const weekStart = index - (index % 7)
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault()
        moveActiveTo(index + 1)
        break
      case 'ArrowLeft':
        event.preventDefault()
        moveActiveTo(index - 1)
        break
      case 'ArrowDown':
        event.preventDefault()
        moveActiveTo(index + 7)
        break
      case 'ArrowUp':
        event.preventDefault()
        moveActiveTo(index - 7)
        break
      case 'Home':
        event.preventDefault()
        moveActiveTo(weekStart)
        break
      case 'End':
        event.preventDefault()
        moveActiveTo(weekStart + 6)
        break
      default:
        break
    }
  }

  function selectDate(date: Date) {
    if (mode === 'date') {
      onChange(date)
    } else {
      onChange({ start: date, end: date })
    }
  }

  function selectQuickRange(range: DateRange) {
    onChange(range)
  }

  const monthLabel = displayMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

  return (
    <div className={cn('inline-flex flex-col gap-3 rounded-lg border border-line bg-surface p-3', className)}>
      {mode === 'range' && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => selectQuickRange({ start: today, end: today })}
            className="rounded-md border border-line px-2 py-1 text-small text-ink hover:bg-surface-subtle"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => selectQuickRange(weekRange(today))}
            className="rounded-md border border-line px-2 py-1 text-small text-ink hover:bg-surface-subtle"
          >
            This week
          </button>
          <button
            type="button"
            onClick={() => {
              const lastWeekDay = startOfDay(today)
              lastWeekDay.setDate(lastWeekDay.getDate() - 7)
              selectQuickRange(weekRange(lastWeekDay))
            }}
            className="rounded-md border border-line px-2 py-1 text-small text-ink hover:bg-surface-subtle"
          >
            Last week
          </button>
        </div>
      )}
      <p className="text-section-title font-semibold text-ink">{monthLabel}</p>
      <div role="grid" aria-label={monthLabel} className="grid grid-cols-7 gap-1 text-center">
        <div role="row" className="contents">
          {WEEKDAY_LABELS.map((label) => (
            <span key={label} role="columnheader" className="text-label uppercase text-muted">
              {label}
            </span>
          ))}
        </div>
        {Array.from({ length: days.length / 7 }, (_, week) => (
          <div key={week} role="row" className="contents">
            {days.slice(week * 7, week * 7 + 7).map((date, column) => {
              const index = week * 7 + column
              const inMonth = date.getMonth() === displayMonth.getMonth()
              const selected =
                value && 'start' in value
                  ? isInRange(date, value)
                  : value instanceof Date
                    ? isSameDay(date, value)
                    : false
              const isToday = isSameDay(date, today)
              const isActive = index === resolvedActiveIndex
              return (
                <div key={date.toISOString()} role="gridcell" className="contents">
                  <button
                    ref={(el) => {
                      dayRefs.current[index] = el
                    }}
                    type="button"
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => {
                      setActiveIndex(index)
                      selectDate(date)
                    }}
                    onKeyDown={(event) => handleGridKeyDown(event, index)}
                    aria-pressed={selected}
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-sm text-small outline-none focus-visible:ring-2 focus-visible:ring-accent-line',
                      inMonth ? 'text-ink' : 'text-muted',
                      selected ? 'bg-accent text-on-accent' : 'hover:bg-surface-subtle',
                      isToday && !selected && 'border border-accent-line',
                    )}
                  >
                    {date.getDate()}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

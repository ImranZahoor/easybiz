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
  const days = buildMonthGrid(displayMonth)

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
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_LABELS.map((label) => (
          <span key={label} className="text-label uppercase text-muted">
            {label}
          </span>
        ))}
        {days.map((date) => {
          const inMonth = date.getMonth() === displayMonth.getMonth()
          const selected =
            value && 'start' in value ? isInRange(date, value) : value instanceof Date ? isSameDay(date, value) : false
          const isToday = isSameDay(date, today)
          return (
            <button
              key={date.toISOString()}
              type="button"
              onClick={() => selectDate(date)}
              aria-pressed={selected}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-sm text-small',
                inMonth ? 'text-ink' : 'text-muted',
                selected ? 'bg-accent text-on-accent' : 'hover:bg-surface-subtle',
                isToday && !selected && 'border border-accent-line',
              )}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

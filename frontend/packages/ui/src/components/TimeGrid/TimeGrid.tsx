import { useEffect, useState } from 'react'
import { cn } from '../../cn'

export interface TimeGridDay {
  key: string
  /** Pre-formatted display label, e.g. "Mon 23 Nov". The frontend owns date formatting. */
  label: string
}

export interface TimeGridProps {
  days: TimeGridDay[]
  /** Hours per day, keyed by day `key`. Missing keys render as 0.0. */
  values: Record<string, number>
  onChange?: (dayKey: string, hours: number) => void
  readOnly?: boolean
  className?: string
}

interface HoursCellProps {
  dayKey: string
  label: string
  value: number
  onChange?: (dayKey: string, hours: number) => void
}

/** A single editable hour cell — keeps its own text buffer so typing isn't clobbered by a stale `value` prop. */
function HoursCell({ dayKey, label, value, onChange }: HoursCellProps) {
  const [text, setText] = useState(value.toFixed(1))

  useEffect(() => {
    setText(value.toFixed(1))
  }, [value])

  return (
    <input
      type="number"
      step={0.5}
      min={0}
      aria-label={`Hours for ${label}`}
      value={text}
      onChange={(event) => {
        const raw = event.target.value
        setText(raw)
        const parsed = Number.parseFloat(raw)
        onChange?.(dayKey, Number.isNaN(parsed) ? 0 : parsed)
      }}
      className="w-16 rounded-md border border-line bg-surface px-1.5 py-1 font-mono text-data-number text-ink focus:outline-none focus:ring-2 focus:ring-accent-line"
    />
  )
}

/** Weekly hours grid: one row of days, each cell read-only or editable, hours shown to one decimal. */
export function TimeGrid({ days, values, onChange, readOnly = false, className }: TimeGridProps) {
  const total = days.reduce((sum, day) => sum + (values[day.key] ?? 0), 0)

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line text-left">
            {days.map((day) => (
              <th
                key={day.key}
                scope="col"
                className="h-[var(--size-row-min)] px-2 text-label font-bold uppercase text-muted"
              >
                {day.label}
              </th>
            ))}
            <th scope="col" className="h-[var(--size-row-min)] px-2 text-right text-label font-bold uppercase text-muted">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="h-[var(--size-row-min)]">
            {days.map((day) => {
              const hours = values[day.key] ?? 0
              return (
                <td key={day.key} className="px-2 py-1.5">
                  {readOnly ? (
                    <span className="font-mono text-data-number text-ink">{hours.toFixed(1)}</span>
                  ) : (
                    <HoursCell dayKey={day.key} label={day.label} value={hours} onChange={onChange} />
                  )}
                </td>
              )
            })}
            <td className="px-2 py-1.5 text-right font-mono text-data-number font-semibold text-ink">
              {total.toFixed(1)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

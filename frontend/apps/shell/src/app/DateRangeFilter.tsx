import { useState } from 'react'
import { Field, Input, Select } from '@easybiz/ui'

export const DATE_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'last_7', label: 'Last 7 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_30', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range' },
]

function iso(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** {start, end} ISO dates for a preset (relative to `now`, injectable for tests). All arithmetic is
 * in UTC so it matches `toISOString` and is timezone-stable. */
export function rangeForPreset(preset: string, now: Date = new Date()): { start: string; end: string } {
  const end = iso(now)
  if (preset === 'today') return { start: end, end }
  if (preset === 'last_7' || preset === 'last_30') {
    const s = new Date(now)
    s.setUTCDate(s.getUTCDate() - (preset === 'last_7' ? 6 : 29))
    return { start: iso(s), end }
  }
  // this_month (default)
  return { start: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), end }
}

/** A date-range filter: preset ranges (Today / Last 7 / This month / Last 30) plus a Custom range
 * that reveals from/to date inputs. Reports the resolved start/end up to the owner. */
export function DateRangeFilter({
  start, end, onChange, defaultPreset = 'this_month',
}: {
  start: string
  end: string
  onChange: (start: string, end: string) => void
  defaultPreset?: string
}) {
  const [preset, setPreset] = useState(defaultPreset)

  function pick(next: string) {
    setPreset(next)
    if (next !== 'custom') {
      const r = rangeForPreset(next)
      onChange(r.start, r.end)
    }
  }

  return (
    <div className="flex items-end gap-2">
      <Field label="Range"><Select options={DATE_PRESETS} value={preset} onValueChange={pick} /></Field>
      {preset === 'custom' && (
        <>
          <Field label="From"><Input type="date" value={start} onChange={(e) => onChange(e.target.value, end)} /></Field>
          <Field label="To"><Input type="date" value={end} onChange={(e) => onChange(start, e.target.value)} /></Field>
        </>
      )}
    </div>
  )
}

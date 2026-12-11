import { useState } from 'react'
import { Calendar, type DateRange } from '@easybiz/ui'
import { Section, Example } from './Section'

const TODAY = new Date(2026, 10, 23)

export function CalendarSection() {
  const [date, setDate] = useState<Date>(TODAY)
  const [range, setRange] = useState<DateRange>({ start: TODAY, end: new Date(2026, 10, 29) })
  return (
    <Section title="Calendar" description="Date and week-range picker with quick-range chips.">
      <Example label="Single date">
        <Calendar mode="date" value={date} onChange={(v) => setDate(v as Date)} today={TODAY} />
      </Example>
      <Example label="Week range">
        <Calendar mode="range" value={range} onChange={(v) => setRange(v as DateRange)} today={TODAY} />
      </Example>
      <Example label="Navigable month (no fixed month prop — try the arrows)">
        <Calendar mode="date" value={date} onChange={(v) => setDate(v as Date)} today={TODAY} />
      </Example>
      <Example label="With time">
        <Calendar mode="date" value={date} onChange={(v) => setDate(v as Date)} today={TODAY} time />
      </Example>
    </Section>
  )
}

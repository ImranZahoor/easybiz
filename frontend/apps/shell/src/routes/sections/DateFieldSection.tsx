import { useState } from 'react'
import { DateField } from '@easybiz/ui'
import { Section, Example } from './Section'

const TODAY = new Date(2026, 10, 23)

export function DateFieldSection() {
  const [value, setValue] = useState<Date | null>(TODAY)
  const [empty, setEmpty] = useState<Date | null>(null)
  const [withTime, setWithTime] = useState<Date | null>(TODAY)
  return (
    <Section title="DateField" description="Text-trigger button pairing Calendar in a Popover, for forms.">
      <Example label="With a value">
        <DateField value={value} onChange={setValue} aria-label="Start date" />
      </Example>
      <Example label="Empty">
        <DateField value={empty} onChange={setEmpty} placeholder="Select date" aria-label="End date" />
      </Example>
      <Example label="Disabled">
        <DateField value={TODAY} onChange={() => {}} disabled aria-label="Fixed date" />
      </Example>
      <Example label="With time (showTime)">
        <DateField value={withTime} onChange={setWithTime} showTime aria-label="Appointment time" />
      </Example>
    </Section>
  )
}

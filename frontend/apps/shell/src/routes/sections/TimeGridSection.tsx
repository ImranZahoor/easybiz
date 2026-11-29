import { useState } from 'react'
import { TimeGrid } from '@easybiz/ui'
import { Section, Example } from './Section'

const days = [
  { key: 'mon', label: 'Mon 23 Nov' },
  { key: 'tue', label: 'Tue 24 Nov' },
  { key: 'wed', label: 'Wed 25 Nov' },
  { key: 'thu', label: 'Thu 26 Nov' },
  { key: 'fri', label: 'Fri 27 Nov' },
]

export function TimeGridSection() {
  const [values, setValues] = useState<Record<string, number>>({
    mon: 7.5,
    tue: 8.0,
    wed: 6.5,
    thu: 7.5,
    fri: 4.0,
  })
  return (
    <Section title="TimeGrid" description="Weekly hours grid — hours always show one decimal.">
      <Example label="Editable">
        <TimeGrid days={days} values={values} onChange={(key, hours) => setValues((v) => ({ ...v, [key]: hours }))} />
      </Example>
      <Example label="Read-only">
        <TimeGrid days={days} values={values} readOnly />
      </Example>
    </Section>
  )
}

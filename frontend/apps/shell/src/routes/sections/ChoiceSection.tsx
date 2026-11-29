import { useState } from 'react'
import { Choice } from '@easybiz/ui'
import { Section, Example } from './Section'

const options = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'all', label: 'All time' },
]

export function ChoiceSection() {
  const [value, setValue] = useState('week')
  return (
    <Section title="Choice" description="Segmented single-select — arrow keys move the selection.">
      <Example label="Segmented">
        <Choice options={options} value={value} onChange={setValue} aria-label="Date range" />
      </Example>
    </Section>
  )
}

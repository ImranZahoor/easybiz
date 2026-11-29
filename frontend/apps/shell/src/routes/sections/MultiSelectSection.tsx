import { useState } from 'react'
import { MultiSelect } from '@easybiz/ui'
import { Section, Example } from './Section'

const options = [
  { value: 'timesheets', label: 'Timesheets' },
  { value: 'users', label: 'Users' },
  { value: 'billing', label: 'Billing' },
]

export function MultiSelectSection() {
  const [value, setValue] = useState<string[]>(['timesheets'])
  return (
    <Section title="MultiSelect" description='Popover checkbox list — the trigger reads "n of m selected".'>
      <Example label="Default">
        {/* No aria-label: the trigger's own visible text ("n of m selected") is already
            a valid accessible name — adding one here would mismatch the visible content. */}
        <MultiSelect options={options} value={value} onChange={setValue} />
      </Example>
    </Section>
  )
}

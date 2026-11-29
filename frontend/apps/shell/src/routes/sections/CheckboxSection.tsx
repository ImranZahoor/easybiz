import { useState } from 'react'
import { Checkbox } from '@easybiz/ui'
import { Section, Example } from './Section'

export function CheckboxSection() {
  const [checked, setChecked] = useState(true)
  return (
    <Section title="Checkbox" description="Token-styled checkbox with an accent checked state.">
      <Example label="Unchecked">
        <Checkbox label="Notify me by email" />
      </Example>
      <Example label="Checked">
        <Checkbox
          label="Notify me by email"
          checked={checked}
          onCheckedChange={(next) => setChecked(next === true)}
        />
      </Example>
      <Example label="Disabled">
        <Checkbox label="Managed by policy" checked disabled />
      </Example>
    </Section>
  )
}

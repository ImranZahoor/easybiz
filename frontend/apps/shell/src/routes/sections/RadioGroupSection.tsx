import { useState } from 'react'
import { RadioGroup, RadioGroupItem } from '@easybiz/ui'
import { Section, Example } from './Section'

export function RadioGroupSection() {
  const [value, setValue] = useState('tenant')
  return (
    <Section title="RadioGroup" description="Classic radio list — token-styled dot + label.">
      <Example label="Options">
        <RadioGroup value={value} onValueChange={setValue} aria-label="Scope">
          <RadioGroupItem value="tenant" label="This company only" />
          <RadioGroupItem value="all" label="All companies" />
        </RadioGroup>
      </Example>
    </Section>
  )
}

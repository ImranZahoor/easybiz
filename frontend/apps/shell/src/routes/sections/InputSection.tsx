import { useState } from 'react'
import { Input } from '@easybiz/ui'
import { Section, Example } from './Section'

export function InputSection() {
  const [value, setValue] = useState('globex-trading')
  return (
    <Section title="Input" description="Text input at control-md height, with an invalid state.">
      <Example label="Default">
        <Input value={value} onChange={(e) => setValue(e.target.value)} aria-label="Company slug" />
      </Example>
      <Example label="Invalid">
        <Input defaultValue="globex" invalid aria-label="Company slug, invalid" />
      </Example>
      <Example label="Disabled">
        <Input defaultValue="Read only" disabled aria-label="Read-only field" />
      </Example>
    </Section>
  )
}

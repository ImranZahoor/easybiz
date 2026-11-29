import { useState } from 'react'
import { TagInput } from '@easybiz/ui'
import { Section, Example } from './Section'

export function TagInputSection() {
  const [value, setValue] = useState(['acme-corp'])
  return (
    <Section
      title="TagInput"
      description="Chip combobox. Type to search. Enter adds, Backspace removes the last one."
    >
      <Example label="Default">
        <TagInput
          value={value}
          onChange={setValue}
          suggestions={['acme-corp', 'globex-trading', 'initech']}
          aria-label="Tenants"
        />
      </Example>
    </Section>
  )
}

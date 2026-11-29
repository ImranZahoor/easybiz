import { useState } from 'react'
import { Select } from '@easybiz/ui'
import { Section, Example } from './Section'

const options = [
  { value: 'viewer', label: 'Viewer' },
  { value: 'editor', label: 'Editor' },
  { value: 'admin', label: 'Admin' },
]

export function SelectSection() {
  const [value, setValue] = useState('editor')
  return (
    <Section title="Select" description="Single-select dropdown — portal-ed listbox with an accent check.">
      <Example label="Default">
        <Select options={options} value={value} onValueChange={setValue} aria-label="Role" />
      </Example>
      <Example label="Placeholder">
        <Select options={options} onValueChange={() => {}} placeholder="Choose a role" aria-label="Role, unset" />
      </Example>
    </Section>
  )
}

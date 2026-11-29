import { useState } from 'react'
import { PasswordField, type PasswordRule } from '@easybiz/ui'
import { Section, Example } from './Section'

const rules: PasswordRule[] = [
  { label: 'At least 12 characters', test: (v) => v.length >= 12 },
  { label: 'At least one number', test: (v) => /\d/.test(v) },
]

export function PasswordFieldSection() {
  const [value, setValue] = useState('correct-horse')
  return (
    <Section
      title="PasswordField"
      description="Input + show/hide, a caps-lock hint, and an optional rule checklist."
    >
      <Example label="With rules">
        <PasswordField value={value} onChange={setValue} rules={rules} />
      </Example>
      <Example label="Error">
        <PasswordField label="Current password" value="" onChange={() => {}} error="Enter your current password." />
      </Example>
    </Section>
  )
}

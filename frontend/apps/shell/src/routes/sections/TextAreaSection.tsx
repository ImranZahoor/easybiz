import { useState } from 'react'
import { TextArea } from '@easybiz/ui'
import { Section, Example } from './Section'

export function TextAreaSection() {
  const [value, setValue] = useState('Hours do not match the approved timesheet.')
  return (
    <Section title="TextArea" description="Multiline input with a char counter and an error state.">
      <Example label="With counter">
        <TextArea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={160}
          aria-label="Reason for rejecting"
        />
      </Example>
      <Example label="Error">
        <TextArea defaultValue="" error="Tell the submitter what to fix." aria-label="Reason, invalid" />
      </Example>
    </Section>
  )
}

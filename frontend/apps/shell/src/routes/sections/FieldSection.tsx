import { useState } from 'react'
import { Field, Input } from '@easybiz/ui'
import { Section, Example } from './Section'

export function FieldSection() {
  const [slug, setSlug] = useState('globex')
  return (
    <Section title="Field" description="Label + control + help or error text.">
      <Example label="With help">
        <Field label="Company slug" help="Shown in the URL. Lowercase letters, numbers and dashes.">
          <Input value={slug} onChange={(e) => setSlug(e.target.value)} />
        </Field>
      </Example>
      <Example label="With error">
        <Field label="Company slug" error="globex is taken. Try globex-trading">
          <Input defaultValue="globex" invalid />
        </Field>
      </Example>
    </Section>
  )
}

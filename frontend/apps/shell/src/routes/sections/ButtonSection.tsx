import { useState } from 'react'
import { Button } from '@easybiz/ui'
import { Section, Example } from './Section'

export function ButtonSection() {
  const [loading, setLoading] = useState(false)
  return (
    <Section
      title="Button"
      description="Variants: primary, secondary, accent-outline, ghost, danger-link, danger. Sizes sm/md/lg. Optional trailing Kbd shortcut."
    >
      <Example label="Primary">
        <Button shortcut="N">Add user</Button>
      </Example>
      <Example label="Secondary">
        <Button variant="secondary">Cancel</Button>
      </Example>
      <Example label="Accent outline">
        <Button variant="accent-outline">Enable</Button>
      </Example>
      <Example label="Ghost">
        <Button variant="ghost">Skip</Button>
      </Example>
      <Example label="Danger link">
        <Button variant="danger-link">Remove user…</Button>
      </Example>
      <Example label="Danger">
        <Button variant="danger">Confirm remove</Button>
      </Example>
      <Example label="Sizes">
        <div className="flex items-center gap-2">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </div>
      </Example>
      <Example label="Loading">
        <Button loading={loading} onClick={() => setLoading((v) => !v)}>
          Save changes
        </Button>
      </Example>
    </Section>
  )
}

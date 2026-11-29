import { Button, EmptyState } from '@easybiz/ui'
import { Section, Example } from './Section'

export function EmptyStateSection() {
  return (
    <Section title="EmptyState" description="Centered placeholder for empty content.">
      <Example label="With action">
        <EmptyState
          title="No API keys yet"
          description="Create a key to let a service call the API on your behalf."
          action={<Button size="sm">Create key</Button>}
        />
      </Example>
    </Section>
  )
}

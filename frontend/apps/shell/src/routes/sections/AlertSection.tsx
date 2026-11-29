import { Alert } from '@easybiz/ui'
import { Section, Example } from './Section'

export function AlertSection() {
  return (
    <Section title="Alert" description="Inline banners. Info uses the accent wash; warn uses the warn tint.">
      <Example label="Info">
        <Alert variant="info" title="Refresh scheduled">
          Permissions sync again at 02:00.
        </Alert>
      </Example>
      <Example label="Warn">
        <Alert variant="warn" title="Session expiring">
          Save your work. You will be signed out in 2 minutes.
        </Alert>
      </Example>
    </Section>
  )
}

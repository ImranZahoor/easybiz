import { Button, useToast } from '@easybiz/ui'
import { Section, Example } from './Section'

export function ToastSection() {
  const toast = useToast()
  return (
    <Section title="Toast" description="Transient notification — ToastProvider is mounted once near the app root.">
      <Example label="Success">
        <Button variant="secondary" size="sm" onClick={() => toast.success('Changes saved', 'Entry for Mon 23 Nov updated.')}>
          Show success
        </Button>
      </Example>
      <Example label="Info">
        <Button variant="secondary" size="sm" onClick={() => toast.info('Sync started', 'This can take a minute.')}>
          Show info
        </Button>
      </Example>
      <Example label="Warning">
        <Button variant="secondary" size="sm" onClick={() => toast.warning('Low balance', 'Add funds before the next run.')}>
          Show warning
        </Button>
      </Example>
      <Example label="Error">
        <Button variant="secondary" size="sm" onClick={() => toast.error('Save failed', 'Check your connection and retry.')}>
          Show error
        </Button>
      </Example>
    </Section>
  )
}

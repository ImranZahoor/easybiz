import { Button, Tooltip } from '@easybiz/ui'
import { Section, Example } from './Section'

export function TooltipSection() {
  return (
    <Section title="Tooltip" description="Shows on hover or keyboard focus, dismisses on Escape.">
      <Example label="Trigger">
        <Tooltip content="Approve this entry">
          <Button variant="secondary" size="sm">
            Approve
          </Button>
        </Tooltip>
      </Example>
    </Section>
  )
}

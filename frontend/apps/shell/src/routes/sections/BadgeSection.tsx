import { Badge } from '@easybiz/ui'
import { Section, Example } from './Section'

export function BadgeSection() {
  return (
    <Section title="Badge" description="Small neutral count pill, used standalone and inside PageHeader/Tabs.">
      <Example label="Count">
        <Badge>5</Badge>
      </Example>
      <Example label="Zero">
        <Badge>0</Badge>
      </Example>
    </Section>
  )
}

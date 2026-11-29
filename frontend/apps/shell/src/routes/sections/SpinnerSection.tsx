import { Spinner } from '@easybiz/ui'
import { Section, Example } from './Section'

export function SpinnerSection() {
  return (
    <Section title="Spinner" description="Indeterminate loading indicator, sized sm/md/lg.">
      <Example label="Small">
        <Spinner size="sm" />
      </Example>
      <Example label="Medium">
        <Spinner size="md" />
      </Example>
      <Example label="Large">
        <Spinner size="lg" />
      </Example>
    </Section>
  )
}

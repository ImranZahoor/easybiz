import { Kbd } from '@easybiz/ui'
import { Section, Example } from './Section'

export function KbdSection() {
  return (
    <Section title="Kbd" description="Keycap chips shown alongside buttons and nav items.">
      <Example label="Single key">
        <Kbd>N</Kbd>
      </Example>
      <Example label="Chord">
        <Kbd>G R</Kbd>
      </Example>
      <Example label="Modifier">
        <Kbd>Ctrl K</Kbd>
      </Example>
      <Example label="Confirm">
        <Kbd>Ctrl Enter</Kbd>
      </Example>
      <Example label="Escape">
        <Kbd>Esc</Kbd>
      </Example>
    </Section>
  )
}

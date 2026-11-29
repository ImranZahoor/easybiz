import { Avatar } from '@easybiz/ui'
import { Section, Example } from './Section'

export function AvatarSection() {
  return (
    <Section title="Avatar" description="Initials-only avatar, sized sm/md/lg.">
      <Example label="Small">
        <Avatar name="Sarah Miller" size="sm" />
      </Example>
      <Example label="Medium">
        <Avatar name="Sarah Miller" size="md" />
      </Example>
      <Example label="Large">
        <Avatar name="Sarah Miller" size="lg" />
      </Example>
    </Section>
  )
}

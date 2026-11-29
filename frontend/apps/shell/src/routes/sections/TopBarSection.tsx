import { TopBar } from '@easybiz/ui'
import { Section, Example } from './Section'

export function TopBarSection() {
  return (
    <Section
      title="TopBar"
      description="Global search, shortcuts, notification bell and the current user's avatar."
    >
      <Example label="Default">
        <div className="w-96">
          <TopBar user={{ name: 'Sarah Miller' }} notificationCount={3} />
        </div>
      </Example>
    </Section>
  )
}

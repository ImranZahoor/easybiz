import { NotificationPanel } from '@easybiz/ui'
import { Section, Example } from './Section'

export function NotificationPanelSection() {
  return (
    <Section title="NotificationPanel" description="Right-panel notification list — sample data, no backend.">
      <Example label="Default">
        <div className="w-80">
          <NotificationPanel
            notifications={[
              {
                id: '1',
                title: 'Timesheet approved',
                body: 'Mon 23 Nov to Fri 27 Nov',
                time: 'Mon 23 Nov',
                read: false,
              },
              {
                id: '2',
                title: 'New user invited',
                body: 'Sarah Miller joined Acme Corp',
                time: 'Fri 20 Nov',
                read: true,
              },
            ]}
          />
        </div>
      </Example>
      <Example label="Empty">
        <div className="w-80">
          <NotificationPanel notifications={[]} />
        </div>
      </Example>
    </Section>
  )
}

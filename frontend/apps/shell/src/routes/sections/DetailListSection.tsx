import { DetailList } from '@easybiz/ui'
import { Section, Example } from './Section'

export function DetailListSection() {
  return (
    <Section
      title="DetailList"
      description="Right-panel content: a figure, key/value rows, and an optional permission diff."
    >
      <Example label="With figure">
        <div className="w-64">
          <DetailList
            figure={{ value: '7.5', label: 'Hours this entry' }}
            items={[
              { key: 'date', label: 'Date', value: 'Mon 23 Nov' },
              { key: 'project', label: 'Project', value: 'Acme onboarding' },
            ]}
          />
        </div>
      </Example>
      <Example label="Permission diff">
        <div className="w-64">
          <DetailList
            diffLabel="Changes"
            diff={[
              { key: 'timesheets.approve', change: 'added' },
              { key: 'users.delete', change: 'removed' },
            ]}
          />
        </div>
      </Example>
    </Section>
  )
}

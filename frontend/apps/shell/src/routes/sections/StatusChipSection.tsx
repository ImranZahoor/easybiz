import { StatusChip, type Status } from '@easybiz/ui'
import { Section, Example } from './Section'

const statuses: Status[] = ['draft', 'submitted', 'approved', 'rejected', 'primary']

export function StatusChipSection() {
  return (
    <Section
      title="StatusChip"
      description="Status pills mapped to the timesheet EntryStatus, plus a neutral primary variant."
    >
      {statuses.map((status) => (
        <Example key={status} label={status}>
          <StatusChip status={status} />
        </Example>
      ))}
    </Section>
  )
}

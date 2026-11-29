import { Pagination } from '@easybiz/ui'
import { Section, Example } from './Section'

export function PaginationSection() {
  return (
    <Section title="Pagination" description="Keyset Newer/Older pager, matching backend cursor paging.">
      <Example label="Default">
        <Pagination summary="12 events today" hasNewer={false} hasOlder />
      </Example>
    </Section>
  )
}

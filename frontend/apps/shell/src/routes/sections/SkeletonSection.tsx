import { Skeleton } from '@easybiz/ui'
import { Section, Example } from './Section'

export function SkeletonSection() {
  return (
    <Section
      title="Skeleton"
      description="Shimmering loading placeholder — size and shape come entirely from className."
    >
      <Example label="Row">
        <Skeleton className="h-4 w-48" />
      </Example>
      <Example label="Block">
        <Skeleton className="h-20 w-40" />
      </Example>
    </Section>
  )
}

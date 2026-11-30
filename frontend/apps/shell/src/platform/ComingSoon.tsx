import { EmptyState } from '@easybiz/ui'

export interface ComingSoonProps {
  label: string
}

/** Placeholder for a platform screen not yet built — the real screen lands in a later task. */
export function ComingSoon({ label }: ComingSoonProps) {
  return <EmptyState title={`${label} — coming soon`} />
}

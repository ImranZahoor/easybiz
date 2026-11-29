import { cn } from '../../cn'

/** Mirrors the backend `EntryStatus` for timesheet entries, plus a neutral "primary" variant. */
export type Status = 'draft' | 'submitted' | 'approved' | 'rejected' | 'primary'

export interface StatusChipProps {
  status: Status
  className?: string
}

const labels: Record<Status, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
  primary: 'Primary',
}

const styles: Record<Status, string> = {
  draft: 'border border-dashed border-line-strong text-muted',
  submitted: 'border border-accent-line bg-accent-tint text-accent-ink',
  approved: 'border border-line bg-surface-subtle text-ink',
  rejected: 'border border-warn bg-warn-tint text-warn-ink',
  primary: 'border border-line bg-surface-subtle text-ink-soft',
}

/** Status pill. Draft = dashed/muted, Submitted = accent, Approved/Primary = neutral, Rejected = warn. */
export function StatusChip({ status, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-small font-medium',
        styles[status],
        className,
      )}
    >
      {labels[status]}
    </span>
  )
}

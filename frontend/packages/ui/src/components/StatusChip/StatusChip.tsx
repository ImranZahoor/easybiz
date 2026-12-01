import { cn } from '../../cn'

/**
 * The timesheet `EntryStatus` (draft/submitted/approved/rejected) + a neutral "primary", plus the
 * platform tenant lifecycle (active/suspended/provisioning).
 */
export type Status =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'primary'
  | 'active'
  | 'suspended'
  | 'provisioning'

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
  active: 'Active',
  suspended: 'Suspended',
  provisioning: 'Provisioning',
}

const styles: Record<Status, string> = {
  draft: 'border border-dashed border-line-strong text-muted',
  submitted: 'border border-accent-line bg-accent-tint text-accent-ink',
  approved: 'border border-line bg-surface-subtle text-ink',
  rejected: 'border border-warn bg-warn-tint text-warn-ink',
  primary: 'border border-line bg-surface-subtle text-ink-soft',
  active: 'border border-ink bg-ink text-on-ink',
  suspended: 'border border-warn bg-warn-tint text-warn-ink',
  provisioning: 'border border-accent-line bg-accent-tint text-accent-ink',
}

/**
 * Status pill. Draft = dashed/muted, Submitted/Provisioning = accent, Approved/Primary = neutral,
 * Rejected/Suspended = warn, Active = ink fill.
 */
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

import { cn } from '../../cn'

/**
 * Mirrors the backend `EntryStatus` for timesheet entries, plus a neutral "primary" variant,
 * the platform tenant lifecycle (`active`/`suspended`/`provisioning`), and the platform module
 * catalog lifecycle (`installed`/`upgrade_pending`/`not_installed`/`missing_code`).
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
  | 'installed'
  | 'upgrade_pending'
  | 'not_installed'
  | 'missing_code'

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
  installed: 'Up to date',
  upgrade_pending: 'Upgrade pending',
  not_installed: 'Available',
  missing_code: 'Missing code',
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
  installed: 'border border-line bg-surface-subtle text-ink',
  upgrade_pending: 'border border-accent-line bg-accent-tint text-accent-ink',
  not_installed: 'border border-dashed border-line-strong text-muted',
  missing_code: 'border border-warn bg-warn-tint text-warn-ink',
}

/**
 * Status pill. Draft/Not installed = dashed/muted, Submitted/Provisioning/Upgrade pending = accent,
 * Approved/Primary/Up to date = neutral, Rejected/Suspended/Missing code = warn, Active = ink fill.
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

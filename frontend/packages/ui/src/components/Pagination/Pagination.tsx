import { cn } from '../../cn'
import { Button } from '../Button/Button'

export interface PaginationProps {
  /** Summary line, e.g. "12 events today". */
  summary: string
  onNewer?: () => void
  onOlder?: () => void
  hasNewer?: boolean
  hasOlder?: boolean
  className?: string
}

/** Keyset ("Newer"/"Older") pager matching backend cursor paging — not page numbers. */
export function Pagination({
  summary,
  onNewer,
  onOlder,
  hasNewer = false,
  hasOlder = false,
  className,
}: PaginationProps) {
  return (
    <div className={cn('flex items-center justify-between gap-4 text-small text-muted', className)}>
      <span>{summary}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onNewer} disabled={!hasNewer}>
          Newer
        </Button>
        <Button variant="secondary" size="sm" onClick={onOlder} disabled={!hasOlder}>
          Older
        </Button>
      </div>
    </div>
  )
}

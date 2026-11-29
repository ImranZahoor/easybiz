import { cn } from '../../cn'

export interface FilterChipItem {
  key: string
  label: string
  value: string
  /** Shows a remove (×) control when true. */
  removable?: boolean
}

export interface FilterBarProps {
  filters: FilterChipItem[]
  onRemove?: (key: string) => void
  /** Fires when the chip body (not the remove control) is clicked, e.g. to reopen a filter popover. */
  onSelect?: (key: string) => void
  className?: string
}

/** Row of filter chips, e.g. "Tenant: All", "Last 7 days". */
export function FilterBar({ filters, onRemove, onSelect, className }: FilterBarProps) {
  if (filters.length === 0) return null

  return (
    <ul className={cn('flex flex-wrap items-center gap-2', className)}>
      {filters.map((filter) => (
        <li
          key={filter.key}
          className="flex items-center gap-1.5 rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-small text-ink-soft"
        >
          <button type="button" onClick={() => onSelect?.(filter.key)} className="flex items-center gap-1 hover:text-ink">
            <span className="text-muted">{filter.label}:</span>
            <span className="font-medium text-ink">{filter.value}</span>
          </button>
          {filter.removable && (
            <button
              type="button"
              aria-label={`Remove ${filter.label} filter`}
              onClick={() => onRemove?.(filter.key)}
              className="text-muted hover:text-ink"
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

import { cn } from '../../cn'
import { Checkbox } from '../Checkbox/Checkbox'

export interface PermissionMatrixResource {
  /** Mono permission code, e.g. "timesheets.entries". */
  code: string
  name: string
  /** Current checked state per action key. Missing keys render unchecked. */
  actions: Record<string, boolean>
}

export interface PermissionMatrixGroup {
  /** Module group label, e.g. "TIMESHEETS". Rendered uppercase. */
  label: string
  resources: PermissionMatrixResource[]
}

export interface PermissionMatrixProps {
  groups: PermissionMatrixGroup[]
  /** Column headers, e.g. ["VIEW", "CREATE", "SUBMIT", "APPROVE"]. */
  actions: string[]
  onChange: (code: string, action: string, checked: boolean) => void
  className?: string
}

/** Grouped checkbox grid: a group label row, then rows = resources (name + mono code) x columns = actions. */
export function PermissionMatrix({ groups, actions, onChange, className }: PermissionMatrixProps) {
  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-body">
        <caption className="sr-only">Permission matrix</caption>
        <thead>
          <tr className="border-b border-line text-left">
            <th scope="col" className="h-[var(--size-row-min)] px-2 text-label font-bold uppercase text-muted">
              Resource
            </th>
            {actions.map((action) => (
              <th
                key={action}
                scope="col"
                className="h-[var(--size-row-min)] px-2 text-center text-label font-bold uppercase text-muted"
              >
                {action}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.label}>
            <tr className="border-b border-line bg-surface-subtle">
              {/* Grouping row — labels the resource ROWS beneath it, so it is intentionally
                  scope-less (scope="colgroup"/"col" would both be semantically wrong here). */}
              <td colSpan={actions.length + 1} className="px-2 py-1.5 text-left text-label font-bold uppercase text-muted">
                {group.label}
              </td>
            </tr>
            {group.resources.map((resource) => (
              <tr key={resource.code} className="h-[var(--size-row-min)] border-b border-line">
                <th scope="row" className="px-2 py-1.5 text-left font-normal">
                  <span className="block text-body text-ink">{resource.name}</span>
                  <span className="block font-mono text-key text-muted">{resource.code}</span>
                </th>
                {actions.map((action) => {
                  const checked = resource.actions[action] ?? false
                  return (
                    <td key={action} className="px-2 py-1.5 text-center">
                      <Checkbox
                        aria-label={`${resource.code} ${action}`}
                        checked={checked}
                        onCheckedChange={(next) => onChange(resource.code, action, next === true)}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

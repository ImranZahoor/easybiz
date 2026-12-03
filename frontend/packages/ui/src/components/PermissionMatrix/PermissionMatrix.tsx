import { cn } from '../../cn'
import { Checkbox } from '../Checkbox/Checkbox'

export interface PermissionCell {
  /** Current checked state. */
  checked: boolean
  /** Granted via a parent role — renders checked + disabled, cannot be toggled here. */
  inherited?: boolean
  /** Has an unsaved local change — renders an accent ring on the cell. */
  dirty?: boolean
}

export interface PermissionMatrixResource {
  /** Mono permission code, e.g. "timesheets.entries". */
  code: string
  name: string
  /** Cell per action key. A missing/undefined key renders blank — no such permission, non-interactive. */
  cells: Record<string, PermissionCell | undefined>
}

export interface PermissionMatrixGroup {
  /** Module group label, e.g. "TIMESHEETS". Rendered uppercase. */
  label: string
  resources: PermissionMatrixResource[]
}

export interface PermissionMatrixColumn {
  /** Permission verb, used to key into `resource.cells` and reported by onChange, e.g. "read". */
  key: string
  /** Header text, e.g. "View". */
  label: string
}

export interface PermissionMatrixProps {
  groups: PermissionMatrixGroup[]
  /** Columns, e.g. [{ key: "read", label: "View" }, …]. */
  actions: PermissionMatrixColumn[]
  /** Fires for own (non-inherited, non-blank) cells only. */
  onChange: (code: string, action: string, checked: boolean) => void
  /** Locks every cell, e.g. for a system role. */
  readOnly?: boolean
  className?: string
}

/** Grouped grid: a group label row, then rows = resources (name + mono code) x columns = actions, cells = own/inherited/blank/dirty states. */
export function PermissionMatrix({ groups, actions, onChange, readOnly, className }: PermissionMatrixProps) {
  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full border-collapse text-body">
        <caption className="sr-only">Permission matrix</caption>
        <thead>
          <tr className="border-b border-line text-left">
            <th scope="col" className="h-[var(--size-row-min)] px-2 text-label font-bold uppercase text-muted">
              Resource
            </th>
            {actions.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="h-[var(--size-row-min)] px-2 text-center text-label font-bold uppercase text-muted"
              >
                {column.label}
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
                {actions.map((column) => {
                  const cell = resource.cells[column.key]
                  return (
                    <td
                      key={column.key}
                      className={cn(
                        'px-2 py-1.5 text-center',
                        cell?.dirty && 'rounded-sm ring-2 ring-inset ring-accent',
                      )}
                    >
                      {cell && (
                        <Checkbox
                          aria-label={`${resource.code} ${column.key}`}
                          checked={cell.checked}
                          disabled={readOnly || cell.inherited}
                          className={cell.inherited ? 'opacity-60' : undefined}
                          onCheckedChange={(next) => {
                            if (readOnly || cell.inherited) return
                            onChange(resource.code, column.key, next === true)
                          }}
                        />
                      )}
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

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

/** Grouped grids: each module group is its own bordered card — a header row (group label + action
 * columns), then rows = resources (name + mono code inline) x columns = actions, cells =
 * own/inherited/blank/dirty states. */
export function PermissionMatrix({ groups, actions, onChange, readOnly, className }: PermissionMatrixProps) {
  return (
    <div className={cn('flex w-full flex-col gap-4', className)}>
      {groups.map((group) => (
        <div key={group.label} className="w-full overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full border-collapse text-body">
            <caption className="sr-only">{group.label} permissions</caption>
            <thead>
              <tr className="border-b border-line bg-surface-subtle text-left">
                <th scope="col" className="h-[var(--size-row-min)] px-3 text-label font-bold uppercase text-muted">
                  {group.label}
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
            <tbody>
              {group.resources.map((resource, index) => (
                <tr
                  key={resource.code}
                  className={cn(
                    'h-[var(--size-row-min)]',
                    index < group.resources.length - 1 && 'border-b border-line',
                  )}
                >
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    <span className="flex items-baseline gap-2">
                      <span className="text-body text-ink">{resource.name}</span>
                      <span className="font-mono text-key text-muted">{resource.code}</span>
                    </span>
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
          </table>
        </div>
      ))}
    </div>
  )
}

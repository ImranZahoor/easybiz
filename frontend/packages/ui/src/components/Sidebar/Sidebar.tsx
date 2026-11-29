import type { ReactNode } from 'react'
import { cn } from '../../cn'
import { Badge } from '../Badge/Badge'
import { Kbd } from '../Kbd/Kbd'

export interface SidebarItem {
  key: string
  label: string
  icon?: ReactNode
  /** Shown as a trailing Kbd chip when expanded, e.g. "G R". */
  shortcut?: string
  badge?: number | string
  href?: string
}

export interface SidebarGroup {
  /** Section label, e.g. "TIMESHEETS". Rendered uppercase; omitted entirely when collapsed. */
  label: string
  items: SidebarItem[]
}

export interface SidebarProps {
  groups: SidebarGroup[]
  activeKey?: string
  /** Collapses to the 56px icon rail — items render icon-only with the label as their accessible name. */
  collapsed?: boolean
  onSelect?: (key: string) => void
  className?: string
}

/** Grouped left nav (section labels + icon/shortcut/badge items; active = accent-wash + aria-current). */
export function Sidebar({ groups, activeKey, collapsed = false, onSelect, className }: SidebarProps) {
  return (
    <nav
      aria-label="Primary"
      className={cn(
        'flex flex-col gap-4 border-r border-line bg-surface py-4',
        collapsed ? 'w-[var(--size-rail)] items-center px-1' : 'w-[var(--size-sidebar)] px-3',
        className,
      )}
    >
      {groups.map((group) => (
        <div key={group.label} className="flex w-full flex-col gap-1">
          {!collapsed && (
            <p className="px-2 pb-1 text-label font-bold uppercase text-muted">{group.label}</p>
          )}
          <ul className="flex w-full flex-col gap-0.5">
            {group.items.map((item) => {
              const active = item.key === activeKey
              const itemClassName = cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-body text-ink-soft hover:bg-surface-subtle',
                collapsed && 'justify-center px-0',
                active && 'bg-accent-wash font-semibold text-ink',
              )
              const content = collapsed ? (
                <span aria-hidden="true">{item.icon}</span>
              ) : (
                <>
                  {item.icon && <span aria-hidden="true">{item.icon}</span>}
                  <span className="flex-1 truncate text-left">{item.label}</span>
                  {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                  {item.badge !== undefined && <Badge>{item.badge}</Badge>}
                </>
              )
              const handleClick = () => onSelect?.(item.key)
              return (
                <li key={item.key}>
                  {item.href ? (
                    <a
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? item.label : undefined}
                      className={itemClassName}
                      onClick={handleClick}
                    >
                      {content}
                    </a>
                  ) : (
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? item.label : undefined}
                      className={itemClassName}
                      onClick={handleClick}
                    >
                      {content}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

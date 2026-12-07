import type { ReactNode } from 'react'
import { cn } from '../../cn'
import { Avatar } from '../Avatar/Avatar'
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

export interface SidebarTenant {
  name: string
  domain: string
}

export interface SidebarProps {
  groups: SidebarGroup[]
  activeKey?: string
  /** Collapses to the 56px icon rail — items render icon-only with the label as their accessible name. */
  collapsed?: boolean
  onSelect?: (key: string) => void
  /** Wordmark shown above the tenant header, e.g. "easybiz". */
  brand?: string
  /** Tenant header: avatar (initials) + name + domain, below the brand wordmark. */
  tenant?: SidebarTenant
  /** Renders a Collapse/Expand control as the sidebar's footer. */
  onToggleCollapse?: () => void
  className?: string
}

function ChevronIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
      <path
        d={direction === 'left' ? 'M10 3L5 8l5 5' : 'M6 3l5 5-5 5'}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Grouped left nav (section labels + icon/shortcut/badge items; active = accent-wash + aria-current). */
export function Sidebar({
  groups,
  activeKey,
  collapsed = false,
  onSelect,
  brand,
  tenant,
  onToggleCollapse,
  className,
}: SidebarProps) {
  const showHeader = Boolean(brand || tenant)

  return (
    <nav
      aria-label="Primary"
      className={cn(
        'flex h-full flex-col border-r border-line bg-surface py-4',
        collapsed ? 'w-[var(--size-rail)] items-center px-1' : 'w-[var(--size-sidebar)] px-3',
        className,
      )}
    >
      {showHeader && (
        <div className={cn('mb-4 flex w-full flex-col gap-3', collapsed ? 'items-center px-0' : 'px-2')}>
          {!collapsed && brand && <p className="text-body-strong font-bold text-ink">{brand}</p>}
          {tenant ? (
            <div className={cn('flex items-center gap-2', collapsed && 'justify-center')}>
              <Avatar name={tenant.name} size="sm" />
              {!collapsed && (
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-body-strong text-ink">{tenant.name}</span>
                  <span className="truncate text-small text-muted">{tenant.domain}</span>
                </div>
              )}
            </div>
          ) : (
            collapsed && brand && <span className="text-body-strong font-bold text-ink">{brand[0]}</span>
          )}
        </div>
      )}
      <div className="flex w-full flex-1 flex-col gap-4 overflow-y-auto">
        {groups.map((group) => (
          <div key={group.label} className="flex w-full flex-col gap-1">
            {!collapsed && group.label && (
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
      </div>
      {onToggleCollapse && (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand' : undefined}
          className={cn(
            'mt-2 flex items-center gap-2 rounded-md py-1.5 text-small text-muted hover:bg-surface-subtle hover:text-ink',
            collapsed ? 'justify-center px-0' : 'w-full px-2',
          )}
        >
          <ChevronIcon direction={collapsed ? 'right' : 'left'} />
          {!collapsed && <span>Collapse</span>}
        </button>
      )}
    </nav>
  )
}

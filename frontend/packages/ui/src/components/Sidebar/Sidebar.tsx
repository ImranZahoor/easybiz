import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { cn } from '../../cn'
import { Avatar } from '../Avatar/Avatar'

export interface SidebarItem {
  key: string
  label: string
  icon?: ReactNode
  /** Shown as trailing muted mono text when expanded, e.g. "G R". */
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
  /**
   * Opt-in: labeled sections become collapsible accordions (chevron header). The section
   * holding the active item always stays open. Off by default so other consumers are unchanged.
   */
  collapsible?: boolean
  /** Groups pinned below the scrolling area (always visible, never collapsed) — e.g. a Company block. */
  footerGroups?: SidebarGroup[]
  /** localStorage key under which the set of collapsed section labels is persisted. */
  persistKey?: string
  /** Section labels collapsed on first load (before the user has toggled anything). */
  defaultCollapsed?: string[]
  className?: string
}

/** The design-system sidebar glyph (a panel with a rail) — the collapse/expand affordance. */
function PanelIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
      <path
        d="M2.5 3h11v10h-11zM6 3v10"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Small disclosure chevron for collapsible section headers (points down when open). */
function DisclosureIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 transition-transform', open ? 'rotate-0' : '-rotate-90')}
    >
      <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Grouped left nav (section labels + icon/shortcut/badge items; active = accent-tint + aria-current). */
export function Sidebar({
  groups,
  activeKey,
  collapsed = false,
  onSelect,
  brand,
  tenant,
  onToggleCollapse,
  collapsible = false,
  footerGroups,
  persistKey,
  defaultCollapsed,
  className,
}: SidebarProps) {
  const showHeader = Boolean(brand || tenant || onToggleCollapse)

  const [collapsedLabels, setCollapsedLabels] = useState<Set<string>>(() => {
    const fallback = () => new Set<string>(defaultCollapsed ?? [])
    if (!persistKey || typeof window === 'undefined') return fallback()
    try {
      const raw = window.localStorage.getItem(persistKey)
      // Persisted choices win once the user has toggled; otherwise start from the defaults.
      return raw ? new Set<string>(JSON.parse(raw) as string[]) : fallback()
    } catch {
      return fallback()
    }
  })

  useEffect(() => {
    if (!persistKey || typeof window === 'undefined') return
    try {
      window.localStorage.setItem(persistKey, JSON.stringify([...collapsedLabels]))
    } catch {
      // storage unavailable (private mode / quota) — collapse state just won't persist.
    }
  }, [collapsedLabels, persistKey])

  const toggleSection = useCallback((label: string) => {
    setCollapsedLabels((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }, [])

  function renderItems(group: SidebarGroup, listId?: string) {
    return (
      <ul id={listId} className="flex w-full flex-col gap-0.5">
        {group.items.map((item) => {
          const active = item.key === activeKey
          const itemClassName = cn(
            'flex items-center gap-2 rounded-md px-2 py-1.5 text-body text-ink-soft hover:bg-surface-subtle',
            // Full width so the selected/hover fill spans the whole nav column (not just the
            // text), matching the design.
            collapsed ? 'justify-center px-0' : 'w-full',
            active && 'bg-accent-tint font-semibold text-accent-ink',
          )
          const content = collapsed ? (
            <span aria-hidden="true">{item.icon}</span>
          ) : (
            <>
              {item.icon && <span aria-hidden="true">{item.icon}</span>}
              <span className="flex-1 truncate text-left">{item.label}</span>
              {item.shortcut && <span className="font-mono text-[11px] text-muted">{item.shortcut}</span>}
              {item.badge !== undefined && (
                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-ink px-1.5 font-mono text-[11px] font-medium text-on-accent">
                  {item.badge}
                </span>
              )}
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
    )
  }

  function renderGroup(group: SidebarGroup, { accordion }: { accordion: boolean }) {
    // Rail mode or label-less groups (e.g. Home): render items directly, no header/accordion.
    if (collapsed || !group.label) {
      return (
        <div key={group.label} className="flex w-full flex-col gap-1">
          {renderItems(group)}
        </div>
      )
    }
    if (!accordion) {
      return (
        <div key={group.label} className="flex w-full flex-col gap-1">
          <p className="px-2 pb-1 text-label font-semibold uppercase tracking-[0.06em] text-muted">{group.label}</p>
          {renderItems(group)}
        </div>
      )
    }
    // Accordion: the section holding the active item is forced open.
    const hasActive = group.items.some((item) => item.key === activeKey)
    const open = hasActive || !collapsedLabels.has(group.label)
    const listId = `sidebar-section-${group.label.replace(/\s+/g, '-').toLowerCase()}`
    return (
      <div key={group.label} className="flex w-full flex-col gap-1">
        <button
          type="button"
          onClick={() => toggleSection(group.label)}
          aria-expanded={open}
          aria-controls={listId}
          className="flex w-full items-center gap-1.5 rounded-md px-2 pb-1 pt-1 text-label font-semibold uppercase tracking-[0.06em] text-muted hover:text-ink"
        >
          <DisclosureIcon open={open} />
          <span className="flex-1 truncate text-left">{group.label}</span>
        </button>
        {open && renderItems(group, listId)}
      </div>
    )
  }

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
          {(brand || onToggleCollapse) && (
            <div className={cn('flex w-full items-center', collapsed ? 'justify-center' : 'justify-between')}>
              {!collapsed && brand && <p className="text-body-strong font-bold text-ink">{brand}</p>}
              {onToggleCollapse && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label={collapsed ? 'Expand' : 'Collapse'}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line text-muted hover:bg-surface-subtle hover:text-ink"
                >
                  <PanelIcon />
                </button>
              )}
            </div>
          )}
          {tenant ? (
            <div
              className={cn(
                'flex items-center gap-2 rounded-md border border-line',
                collapsed ? 'justify-center p-1' : 'p-2',
              )}
            >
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
        {groups.map((group) => renderGroup(group, { accordion: collapsible && !collapsed }))}
      </div>
      {footerGroups && footerGroups.length > 0 && (
        <div className={cn('mt-2 flex w-full flex-col gap-4 border-t border-line pt-3', collapsed && 'items-center')}>
          {footerGroups.map((group) => renderGroup(group, { accordion: false }))}
        </div>
      )}
    </nav>
  )
}

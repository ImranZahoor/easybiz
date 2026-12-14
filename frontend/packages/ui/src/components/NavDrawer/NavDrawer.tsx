import type { ReactNode } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import { cn } from '../../cn'
import { Sidebar, type SidebarGroup, type SidebarTenant } from '../Sidebar/Sidebar'

export interface NavDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: SidebarGroup[]
  activeKey?: string
  onSelect: (key: string) => void
  /** Passed through to the inner `Sidebar`'s own brand/tenant header. */
  brand?: string
  tenant?: SidebarTenant
  /** Extra content rendered above the `Sidebar`, e.g. a custom brand/badge header. */
  header?: ReactNode
  /** Identity + actions (e.g. Account/Logout), rendered below the nav. */
  footer?: ReactNode
  /** Passed through to the inner `Sidebar` — collapsible accordion sections. */
  collapsible?: boolean
  /** Passed through to the inner `Sidebar` — groups pinned below the scrolling area. */
  footerGroups?: SidebarGroup[]
  /** Passed through to the inner `Sidebar` — localStorage key for collapsed-section state. */
  persistKey?: string
  /** Passed through to the inner `Sidebar` — sections collapsed on first load. */
  defaultCollapsed?: string[]
}

/**
 * Off-canvas mobile nav — a left-anchored Radix Dialog: focus trap, Esc/scrim-click close,
 * body-scroll lock, slide-in transition. Wraps the same `Sidebar` used on desktop/tablet
 * (always full, never collapsed). Selecting a nav item navigates and closes the drawer.
 */
export function NavDrawer({
  open,
  onOpenChange,
  groups,
  activeKey,
  onSelect,
  brand,
  tenant,
  header,
  footer,
  collapsible,
  footerGroups,
  persistKey,
  defaultCollapsed,
}: NavDrawerProps) {
  function handleSelect(key: string) {
    onSelect(key)
    onOpenChange(false)
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <RadixDialog.Content
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex w-[var(--size-sidebar)] flex-col bg-surface shadow-overlay focus:outline-none',
            'transition-transform duration-200 data-[state=closed]:-translate-x-full data-[state=open]:translate-x-0',
          )}
        >
          <RadixDialog.Title className="sr-only">Navigation</RadixDialog.Title>
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Sidebar
              groups={groups}
              footerGroups={footerGroups}
              collapsible={collapsible}
              persistKey={persistKey}
              defaultCollapsed={defaultCollapsed}
              activeKey={activeKey}
              onSelect={handleSelect}
              brand={brand}
              tenant={tenant}
              className="h-full border-0"
            />
          </div>
          {footer && <div className="border-t border-line p-4">{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

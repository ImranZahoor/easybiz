import { useMemo } from 'react'
import { CommandPalette, type CommandSection } from '@easybiz/ui'
import type { MenuItemOut } from '@easybiz/api-client'
import { menuShortcuts } from './menuToNav'

export interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The server-provided menu — "Go to" items are built from it (navigation only, no record search). */
  menu: MenuItemOut[]
  onNavigate: (route: string) => void
  onShowShortcuts: () => void
  onLogout: () => void
}

/**
 * The ⌘K command palette for the shell: a "Go to" section built from the menu (each item
 * navigates, labelled with its G-key) plus global actions. It searches commands, not records —
 * full-text record search needs a backend search API that doesn't exist yet.
 */
export function CommandMenu({ open, onOpenChange, menu, onNavigate, onShowShortcuts, onLogout }: CommandMenuProps) {
  const sections = useMemo<CommandSection[]>(() => {
    const keysByRoute = new Map(menuShortcuts(menu).map((shortcut) => [shortcut.route, shortcut.keys]))
    const goTo = menu.map((item) => ({
      id: item.route,
      label: item.label,
      shortcut: keysByRoute.get(item.route),
      onSelect: () => onNavigate(item.route),
    }))
    const actions = [
      { id: 'shortcuts', label: 'Keyboard shortcuts', shortcut: '?', onSelect: onShowShortcuts },
      { id: 'logout', label: 'Log out', onSelect: onLogout },
    ]

    const result: CommandSection[] = []
    if (goTo.length > 0) result.push({ heading: 'Go to', items: goTo })
    result.push({ heading: 'Actions', items: actions })
    return result
  }, [menu, onNavigate, onShowShortcuts, onLogout])

  return (
    <CommandPalette open={open} onOpenChange={onOpenChange} sections={sections} placeholder="Search or jump to…" />
  )
}

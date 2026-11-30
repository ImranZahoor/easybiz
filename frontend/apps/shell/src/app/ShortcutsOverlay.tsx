import { Dialog, Kbd } from '@easybiz/ui'
import type { NavShortcut } from './menuToNav'

export interface ShortcutsOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The navigable "G <key>" shortcuts for the current menu. */
  navShortcuts: NavShortcut[]
}

interface Row {
  label: string
  keys: string
}

// Always-available keys, independent of the menu.
const GENERAL: Row[] = [
  { label: 'Open this shortcuts list', keys: '?' },
  { label: 'Close a dialog, panel, or menu', keys: 'Esc' },
  { label: 'Confirm a form', keys: 'Ctrl Enter' },
]

function ShortcutRows({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label uppercase text-muted">{title}</p>
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4">
          <span className="text-body text-ink">{row.label}</span>
          <Kbd>{row.keys}</Kbd>
        </div>
      ))}
    </div>
  )
}

/**
 * The keyboard shortcuts reference, opened from the TopBar "Shortcuts" control or the `?`
 * key. Lists the navigation ("Go to") shortcuts for the current menu plus the general keys.
 */
export function ShortcutsOverlay({ open, onOpenChange, navShortcuts }: ShortcutsOverlayProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Keyboard shortcuts">
      <div className="flex flex-col gap-5">
        {navShortcuts.length > 0 && (
          <ShortcutRows
            title="Go to"
            rows={navShortcuts.map((shortcut) => ({ label: shortcut.label, keys: shortcut.keys }))}
          />
        )}
        <ShortcutRows title="General" rows={GENERAL} />
      </div>
    </Dialog>
  )
}

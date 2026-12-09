import { useEffect, useRef } from 'react'
import type { NavShortcut } from './menuToNav'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

// A Dialog/SidePanel is open — don't navigate out from under it or stack the overlay on top.
function isModalOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null
}

/**
 * The shell's global keyboard shortcuts: Ctrl/Cmd+K opens the command palette; `?` opens the
 * shortcuts overlay; and a "G" then a letter within 1.2s navigates to the menu item whose
 * shortcut is "G <letter>". The G/`?` shortcuts are ignored while a text field is focused, a
 * modifier is held, or a modal is open, so they never hijack typing or browser keys; Ctrl/Cmd+K
 * works from anywhere except inside an open modal.
 */
export function useShellShortcuts(
  navShortcuts: NavShortcut[],
  onNavigate: (route: string) => void,
  onShortcuts: () => void,
  onPalette: () => void,
  onToggleSidebar?: () => void,
) {
  const awaitingSecondKey = useRef(false)
  const resetTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
        if (isModalOpen()) return
        event.preventDefault()
        onPalette()
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || isModalOpen()) return

      if (event.key === '?') {
        event.preventDefault()
        onShortcuts()
        return
      }

      if (event.key === '[' && onToggleSidebar) {
        event.preventDefault()
        onToggleSidebar()
        return
      }

      if (awaitingSecondKey.current) {
        awaitingSecondKey.current = false
        window.clearTimeout(resetTimer.current)
        const match = navShortcuts.find((shortcut) => shortcut.keys === `G ${event.key.toUpperCase()}`)
        if (match) {
          event.preventDefault()
          onNavigate(match.route)
        }
        return
      }

      if (event.key === 'g' || event.key === 'G') {
        awaitingSecondKey.current = true
        window.clearTimeout(resetTimer.current)
        resetTimer.current = window.setTimeout(() => {
          awaitingSecondKey.current = false
        }, 1200)
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      window.clearTimeout(resetTimer.current)
    }
  }, [navShortcuts, onNavigate, onShortcuts, onPalette, onToggleSidebar])
}

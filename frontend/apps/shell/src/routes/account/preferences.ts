import { useCallback, useState } from 'react'

const START_PAGE_KEY = 'easybiz-start-page'
const DEFAULT_START_PAGE = '/'

/** The persisted start-page route, or null if unset/unreadable — read outside React (e.g. the login redirect). */
export function getStoredStartPage(): string | null {
  try {
    return localStorage.getItem(START_PAGE_KEY)
  } catch {
    return null
  }
}

/** The post-login landing route: the stored start page when it's a current menu route, else Home. */
export function resolveStartPage(menuRoutes: string[]): string {
  const stored = getStoredStartPage()
  if (!stored || stored === DEFAULT_START_PAGE) return DEFAULT_START_PAGE
  return menuRoutes.includes(stored) ? stored : DEFAULT_START_PAGE
}

/** The route the shell lands on after sign-in, persisted in localStorage. */
export function useStartPage() {
  const [startPage, setStartPageState] = useState(
    () => localStorage.getItem(START_PAGE_KEY) ?? DEFAULT_START_PAGE,
  )

  const setStartPage = useCallback((route: string) => {
    setStartPageState(route)
    localStorage.setItem(START_PAGE_KEY, route)
  }, [])

  return { startPage, setStartPage }
}

const NOTIFICATION_PREFS_KEY = 'easybiz-notification-prefs'

export interface NotificationPrefsState {
  panelPinned: boolean
  singleKeyShortcuts: boolean
}

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefsState = {
  panelPinned: false,
  singleKeyShortcuts: true,
}

function loadNotificationPrefs(): NotificationPrefsState {
  const raw = localStorage.getItem(NOTIFICATION_PREFS_KEY)
  if (!raw) return DEFAULT_NOTIFICATION_PREFS
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPrefsState>
    return {
      panelPinned: parsed.panelPinned ?? DEFAULT_NOTIFICATION_PREFS.panelPinned,
      singleKeyShortcuts: parsed.singleKeyShortcuts ?? DEFAULT_NOTIFICATION_PREFS.singleKeyShortcuts,
    }
  } catch {
    return DEFAULT_NOTIFICATION_PREFS
  }
}

/** Client-only panel/keyboard preferences (localStorage). Channel preferences live in the backend. */
export function useNotificationPrefs() {
  const [prefs, setPrefs] = useState<NotificationPrefsState>(() => loadNotificationPrefs())

  const persist = useCallback((next: NotificationPrefsState) => {
    setPrefs(next)
    localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(next))
  }, [])

  const setPanelPinned = useCallback((value: boolean) => persist({ ...prefs, panelPinned: value }), [prefs, persist])
  const setSingleKeyShortcuts = useCallback(
    (value: boolean) => persist({ ...prefs, singleKeyShortcuts: value }),
    [prefs, persist],
  )

  return { prefs, setPanelPinned, setSingleKeyShortcuts }
}

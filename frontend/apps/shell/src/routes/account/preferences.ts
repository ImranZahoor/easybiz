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

/** A notification event's per-channel toggles. */
export interface NotificationChannels {
  inApp: boolean
  email: boolean
}

/** Mutable notification events — "New sign-in" is always-on and intentionally excluded. */
export const NOTIFICATION_EVENTS = ['entry_approved', 'entry_rejected', 'review_waiting'] as const
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number]

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEvent, string> = {
  entry_approved: 'Entry approved',
  entry_rejected: 'Entry rejected',
  review_waiting: 'Review waiting',
}

export interface NotificationPrefsState {
  events: Record<NotificationEvent, NotificationChannels>
  panelPinned: boolean
  singleKeyShortcuts: boolean
}

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefsState = {
  events: {
    entry_approved: { inApp: true, email: false },
    entry_rejected: { inApp: true, email: true },
    review_waiting: { inApp: true, email: false },
  },
  panelPinned: false,
  singleKeyShortcuts: true,
}

function loadNotificationPrefs(): NotificationPrefsState {
  const raw = localStorage.getItem(NOTIFICATION_PREFS_KEY)
  if (!raw) return DEFAULT_NOTIFICATION_PREFS
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPrefsState>
    return {
      events: { ...DEFAULT_NOTIFICATION_PREFS.events, ...parsed.events },
      panelPinned: parsed.panelPinned ?? DEFAULT_NOTIFICATION_PREFS.panelPinned,
      singleKeyShortcuts: parsed.singleKeyShortcuts ?? DEFAULT_NOTIFICATION_PREFS.singleKeyShortcuts,
    }
  } catch {
    return DEFAULT_NOTIFICATION_PREFS
  }
}

/**
 * Sample notification preferences — all client-persisted (localStorage), no backend.
 * "New sign-in" is always-on and has no entry here; callers render it checked + disabled.
 */
export function useNotificationPrefs() {
  const [prefs, setPrefs] = useState<NotificationPrefsState>(() => loadNotificationPrefs())

  const persist = useCallback((next: NotificationPrefsState) => {
    setPrefs(next)
    localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(next))
  }, [])

  const setEventChannel = useCallback(
    (event: NotificationEvent, channel: keyof NotificationChannels, value: boolean) => {
      persist({ ...prefs, events: { ...prefs.events, [event]: { ...prefs.events[event], [channel]: value } } })
    },
    [prefs, persist],
  )

  const setPanelPinned = useCallback((value: boolean) => persist({ ...prefs, panelPinned: value }), [prefs, persist])
  const setSingleKeyShortcuts = useCallback(
    (value: boolean) => persist({ ...prefs, singleKeyShortcuts: value }),
    [prefs, persist],
  )

  return { prefs, setEventChannel, setPanelPinned, setSingleKeyShortcuts }
}

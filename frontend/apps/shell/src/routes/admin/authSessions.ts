import {
  useEasybizCoreApiAuthDeleteSession,
  useEasybizCoreApiAuthLogoutAll,
  useEasybizCoreApiAuthSessions,
} from '@easybiz/api-client'

/** The caller's active sessions (one per refresh family), newest first. */
export function useSessions() {
  return useEasybizCoreApiAuthSessions()
}

/** Revokes one of the caller's refresh families, by `family`. */
export function useDeleteSession() {
  return useEasybizCoreApiAuthDeleteSession()
}

/** Revokes every refresh family for the caller (signs them out everywhere). */
export function useLogoutAll() {
  return useEasybizCoreApiAuthLogoutAll()
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * An ISO-8601 `created_at` -> `"Mon 23 Nov"` (the voice convention: short weekday +
 * day + short month — see `timesheets/entries.ts`'s `formatWorkDate`). Unlike that
 * helper, this parses a full datetime (not a date-only string) in local time, since
 * a session's "started" moment is a point in time, not a calendar work-date. Falls
 * back to the raw string if unparseable.
 */
export function formatSessionDate(createdAt: string): string {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return createdAt
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`
}

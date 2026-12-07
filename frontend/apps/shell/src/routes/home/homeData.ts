import {
  useEasybizCoreApiCoreRoutesHome,
  useEasybizModulesTimesheetsApiSummary,
  type TimesheetsWeekDayOut,
} from '@easybiz/api-client'

// Home is the index route: a failed aggregate must degrade to a partial dashboard (the render
// path already tolerates undefined data), not error-page the whole landing — hence throwOnError:false.

/** Company counts + recent activity for the Home dashboard, each field gated by caller perms. */
export function useHomeSummary() {
  return useEasybizCoreApiCoreRoutesHome({ query: { throwOnError: false } })
}

/** The caller's current week + review totals. Fetched only when `enabled` (the timesheets module is on). */
export function useTimesheetsSummary(enabled: boolean) {
  return useEasybizModulesTimesheetsApiSummary({ query: { enabled, throwOnError: false } })
}

export type DayCellState = 'approved' | 'rejected' | 'submitted' | 'draft' | 'empty'

export interface DayCell {
  date: string
  hours: number
  state: DayCellState
}

/**
 * Maps a week day's per-status counts to one cell state, precedence
 * rejected > submitted > draft > approved — `'empty'` when the day has no
 * entries at all (every count and `hours` is 0).
 */
export function dayCellFor(day: TimesheetsWeekDayOut): DayCell {
  const { date, hours, draft, submitted, approved, rejected } = day
  let state: DayCellState
  if (rejected > 0) state = 'rejected'
  else if (submitted > 0) state = 'submitted'
  else if (draft > 0) state = 'draft'
  else if (approved > 0) state = 'approved'
  else state = 'empty'
  return { date, hours, state }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseIsoDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
}

/** `"2026-11-23"` -> `"Mon 23"` — the day cell's compact label. */
export function formatCellDate(date: string): string {
  const parsed = parseIsoDate(date)
  if (Number.isNaN(parsed.getTime())) return date
  return `${WEEKDAYS[parsed.getUTCDay()]} ${parsed.getUTCDate()}`
}

/** `("2026-11-23", "2026-11-29")` -> `"23–29 Nov"` (or `"30 Nov–6 Dec"` across months). */
export function formatWeekRange(start: string, end: string): string {
  const startDate = parseIsoDate(start)
  const endDate = parseIsoDate(end)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return `${start}–${end}`
  const endLabel = `${endDate.getUTCDate()} ${MONTHS[endDate.getUTCMonth()]}`
  const sameMonth =
    startDate.getUTCMonth() === endDate.getUTCMonth() && startDate.getUTCFullYear() === endDate.getUTCFullYear()
  return sameMonth ? `${startDate.getUTCDate()}–${endLabel}` : `${startDate.getUTCDate()} ${MONTHS[startDate.getUTCMonth()]}–${endLabel}`
}

/** `at` (an ISO timestamp) -> a short relative label, e.g. `"5m ago"`, `"3h ago"`, `"2d ago"`. */
export function formatRelativeTime(at: string): string {
  const then = new Date(at).getTime()
  if (Number.isNaN(then)) return at
  const diffMin = Math.max(0, Math.round((Date.now() - then) / 60000))
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.round(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return `${Math.round(diffHr / 24)}d ago`
}

/** Today's date, e.g. `"Sun 7 Dec 2026"` — matches the voice convention used across the shell. */
export function formatTodayLabel(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`
}

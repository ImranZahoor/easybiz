import {
  useEasybizModulesTimesheetsApiApproveEntry,
  useEasybizModulesTimesheetsApiListEntries,
  useEasybizModulesTimesheetsApiRejectEntry,
  type EntryOut,
} from '@easybiz/api-client'

/** The subset of `MeOut` the policy gate needs. */
export interface Viewer {
  id: string
}

export type CanApproveResult = { ok: true } | { ok: false; reason: 'own' }

/**
 * The only **client-knowable** approval gate: an approver can't approve their
 * own entry (`entry.user_id === viewer.id`). The per-approver `approval_limit`
 * (ABAC) is NOT checked here — the frontend can't read its own limit off
 * `/auth/me`, so an over-limit entry looks approvable client-side and is only
 * caught when the server's ABAC rejects the approve mutation (see
 * `ReviewQueue`'s per-row denied-id tracking). The server is the authority
 * throughout; this is purely a UX pre-disable for the one case we *can* know.
 */
export function canApprove(entry: EntryOut, viewer: Viewer): CanApproveResult {
  if (entry.user_id === viewer.id) return { ok: false, reason: 'own' }
  return { ok: true }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-11-24"` -> `"Tue 24 Nov"` (the voice convention: short weekday + day + short month). */
export function formatWorkDate(workDate: string): string {
  const [year, month, day] = workDate.split('-').map(Number)
  if (!year || !month || !day) return workDate
  const date = new Date(Date.UTC(year, month - 1, day))
  return `${WEEKDAYS[date.getUTCDay()]} ${day} ${MONTHS[month - 1]}`
}

/** Hours always render to one decimal place, e.g. `"7.5"`. Falls back to the raw string if unparseable. */
export function formatHours(hours: string): string {
  const parsed = Number.parseFloat(hours)
  return Number.isFinite(parsed) ? parsed.toFixed(1) : hours
}

/** Total hours across a set of entries, as a number (caller formats with `formatHours`/`toFixed`). */
export function sumHours(entries: EntryOut[]): number {
  return entries.reduce((total, entry) => total + (Number.parseFloat(entry.hours) || 0), 0)
}

/**
 * The `work_date` span of a set of entries, formatted per `formatWorkDate`, e.g.
 * `"Mon 23 Nov – Sun 29 Nov"` (single date when min === max). `null` when empty, so
 * the caller can omit the range segment entirely.
 */
export function formatWorkDateRange(entries: EntryOut[]): string | null {
  if (entries.length === 0) return null
  const dates = entries.map((entry) => entry.work_date).sort()
  const min = dates[0]!
  const max = dates[dates.length - 1]!
  return min === max ? formatWorkDate(min) : `${formatWorkDate(min)} – ${formatWorkDate(max)}`
}

/** Submitted entries awaiting this approver's decision — an approver sees all submitted entries. */
export function useReviewableEntries() {
  return useEasybizModulesTimesheetsApiListEntries({ status: 'submitted' })
}

export function useApproveEntry() {
  return useEasybizModulesTimesheetsApiApproveEntry()
}

export function useRejectEntry() {
  return useEasybizModulesTimesheetsApiRejectEntry()
}

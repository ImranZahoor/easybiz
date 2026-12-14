import { formatHolidayDate } from './calendarForm'

/** `"2026-12-08"` -> `"Mon 8 Dec"` (house style; weekday, no year) for the compliance dashboard's
 *  date columns; `null` -> `"—"`. */
export function formatComplianceDate(value: string | null): string {
  return value ? formatHolidayDate(value) : '—'
}

/** Whole calendar days between today and `value` (negative once `value` is in the past) —
 *  compares UTC midnights, not wall-clock time, so it's stable regardless of time of day. */
export function daysUntil(value: string, today: Date = new Date()): number {
  const [year, month, day] = value.split('-').map(Number)
  const target = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  return Math.round((target - todayUtc) / 86_400_000)
}

/** A document's days-to-expiry for the dashboard: `null` when it has no `expiry_date` at all
 *  (not every document kind expires), otherwise the day count (negative once expired). */
export function documentDaysLeft(expiryDate: string | null, today: Date = new Date()): number | null {
  return expiryDate ? daysUntil(expiryDate, today) : null
}

/** The expiring-documents table's status text: "Expired" once past, "Expires today" on the day,
 *  otherwise "in N day(s)". */
export function documentStatusLabel(daysLeft: number): string {
  if (daysLeft < 0) return 'Expired'
  if (daysLeft === 0) return 'Expires today'
  return `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`
}

/** Bucketed label for a days-until value — powers the per-column select filter (few stable options). */
export function dueBucket(daysLeft: number | null): string {
  if (daysLeft === null) return '—'
  if (daysLeft < 0) return 'Expired'
  if (daysLeft <= 7) return 'Within a week'
  if (daysLeft <= 30) return 'Within a month'
  return 'Later'
}

/** `weekend_days` is Mon=0..Sun=6 (see `CalendarOut`); these are the Add/Edit checkboxes' labels, in order. */
export const WEEKEND_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

/** The grid's Weekend days column: "Sat, Sun" from `[5, 6]`, sorted Mon→Sun regardless of input order. */
export function weekendDaysLabel(days: number[]): string {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => WEEKEND_DAY_LABELS[day] ?? String(day))
    .join(', ')
}

/** Toggles a day (0..6) in the Add/Edit form's weekend-days array, keeping it sorted. */
export function toggleWeekendDay(days: number[], day: number): number[] {
  const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
  return next.sort((a, b) => a - b)
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-03-23"` -> `"Mon 23 Mar"` — the holiday list's date column (house style; weekday, no year). */
export function formatHolidayDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${WEEKDAY_LABELS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

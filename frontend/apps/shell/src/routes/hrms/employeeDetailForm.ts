import type { ContractKind, CustomFieldOut, EducationOut, EmployeeOut, EmploymentEventOut } from '@easybiz/api-client'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2023-03-01"` -> `"1 Mar 2023"` (house style; no leading zero); `null`/empty -> `"—"`. */
export function formatEmployeeDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/**
 * `"YYYY-MM-DD"` -> a local-midnight `Date` (the inverse of `dateToIso` in `employeeForm.ts`) —
 * for prefilling a `DateField` from a stored date. `null`/empty -> `null`.
 */
export function parseIsoDate(value: string | null): Date | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return null
  return new Date(year, month - 1, day)
}

/** `("2023-03-01", null)` -> `"1 Mar 2023 – Present"`; both null -> `"—"`. */
export function dateRangeLabel(start: string | null, end: string | null): string {
  if (!start && !end) return '—'
  const startLabel = start ? formatEmployeeDate(start) : '—'
  const endLabel = end ? formatEmployeeDate(end) : 'Present'
  return `${startLabel} – ${endLabel}`
}

/** A contract's `end_date` reads "Open-ended" (not "Present" — that wording is for education/experience ranges). */
export function contractEndLabel(end: string | null): string {
  return end ? formatEmployeeDate(end) : 'Open-ended'
}

/** Decimal string (or null) -> one-decimal display, e.g. `"40.00"` -> `"40.0"`; null -> `"—"`. */
export function formatWeeklyHours(value: string | null): string {
  if (value === null || value === '') return '—'
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(1) : value
}

export const CONTRACT_KIND_OPTIONS: { value: ContractKind; label: string }[] = [
  { value: 'permanent', label: 'Permanent' },
  { value: 'fixed_term', label: 'Fixed term' },
  { value: 'contractor', label: 'Contractor' },
]

const CONTRACT_KIND_LABELS: Record<ContractKind, string> = {
  permanent: 'Permanent',
  fixed_term: 'Fixed term',
  contractor: 'Contractor',
}

export function contractKindLabel(kind: ContractKind): string {
  return CONTRACT_KIND_LABELS[kind] ?? kind
}

const HISTORY_KIND_LABELS: Record<EmploymentEventOut['kind'], string> = {
  hired: 'Hired',
  transferred: 'Transferred',
  promoted: 'Promoted',
  status_changed: 'Status changed',
  terminated: 'Terminated',
}

export function historyKindLabel(kind: EmploymentEventOut['kind']): string {
  return HISTORY_KIND_LABELS[kind] ?? kind
}

/** `"Frontend Engineer" -> "Senior Frontend Engineer" · Annual review` — omits the arrow when
 *  only one side is present, and the note when there isn't one. */
export function historyDetailLine(event: EmploymentEventOut): string {
  const parts: string[] = []
  if (event.from_value && event.to_value) parts.push(`${event.from_value} → ${event.to_value}`)
  else if (event.to_value) parts.push(event.to_value)
  else if (event.from_value) parts.push(event.from_value)
  if (event.note) parts.push(event.note)
  return parts.join(' · ')
}

/** Mockup wording: an unset `probation_end` reads "Confirmed" (probation passed), not "—". */
export function probationLabel(probationEnd: string | null): string {
  return probationEnd ? formatEmployeeDate(probationEnd) : 'Confirmed'
}

/** `degree` + `field_of_study` combined for the education table's "Qualification" column. */
export function qualificationLabel(education: Pick<EducationOut, 'degree' | 'field_of_study'>): string {
  if (education.degree && education.field_of_study) return `${education.degree} · ${education.field_of_study}`
  return education.degree || education.field_of_study || '—'
}

/** The full name the Terminate panel's typed-confirm gate must match exactly. */
export function employeeFullName(employee: Pick<EmployeeOut, 'first_name' | 'last_name'>): string {
  return `${employee.first_name} ${employee.last_name}`
}

/** A document's `file_ref` is empty until file storage ships — reads a muted placeholder instead
 *  of a blank cell, with no upload widget offered. */
export function documentFileRefLabel(fileRef: string): string {
  return fileRef || '— (metadata only)'
}

/** A custom field's stored value rendered for read-only display, per its registered `kind`. */
export function customValueDisplay(field: Pick<CustomFieldOut, 'kind'>, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field.kind === 'boolean') return value ? 'Yes' : 'No'
  if (field.kind === 'date' && typeof value === 'string') return formatEmployeeDate(value)
  return String(value)
}

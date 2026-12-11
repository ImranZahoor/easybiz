import type { EmployeeOut } from '@easybiz/api-client'

/**
 * The custom-field `kind` values the Add-field form offers. The schema types `kind` as a bare
 * `string` (no generated enum) — these five are what the backend's custom-field validator accepts
 * (see `test_hr_custom_fields.py`): string/number/boolean/date/enum.
 */
export const CUSTOM_FIELD_KIND_OPTIONS = [
  { value: 'string', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Yes/No' },
  { value: 'date', label: 'Date' },
  { value: 'enum', label: 'Choice' },
] as const

const KIND_LABELS: Record<string, string> = Object.fromEntries(
  CUSTOM_FIELD_KIND_OPTIONS.map((option) => [option.value, option.label]),
)

/** Display label for a field's `kind` in the Type column — falls back to the raw value, Title Cased,
 *  for any kind the five known options don't cover. */
export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? (kind.charAt(0).toUpperCase() + kind.slice(1))
}

/**
 * How many employees have a non-empty value for a custom field's `key`, for the Filled column.
 * A present `false`/`0` counts as filled (an explicit answer); a missing key, `null` or `''` does
 * not.
 */
export function countFilledCustomField(employees: EmployeeOut[], key: string): number {
  return employees.filter((employee) => {
    const value = employee.custom?.[key]
    return value !== undefined && value !== null && value !== ''
  }).length
}

import type { OrgUnitOut } from '@easybiz/api-client'

/** Grouping options for the Headcount tab's selector — the backend's three valid `group_by` values. */
export const HEADCOUNT_GROUP_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'status', label: 'Status' },
  { value: 'org_unit', label: 'Org unit' },
  { value: 'position', label: 'Position' },
]

/** Tenure buckets in display order, keyed by the backend's bucket keys. */
export const TENURE_BUCKETS: ReadonlyArray<{ key: string; label: string }> = [
  { key: '<1y', label: 'Under 1 year' },
  { key: '1-3y', label: '1–3 years' },
  { key: '3-5y', label: '3–5 years' },
  { key: '5y+', label: '5+ years' },
]

/** Human label for an employee status key; `null` (no status set) and unknowns stay readable. */
export function statusLabel(key: string | null): string {
  if (key === null) return 'No status'
  return key.charAt(0).toUpperCase() + key.slice(1)
}

/** Flattens the (possibly nested) org-unit tree into a flat id→name map for key resolution. */
export function orgUnitNames(units: OrgUnitOut[]): Map<string, string> {
  const map = new Map<string, string>()
  const walk = (list: OrgUnitOut[]) => {
    for (const unit of list) {
      map.set(unit.id, unit.name)
      if (unit.children) walk(unit.children)
    }
  }
  walk(units)
  return map
}

/** Resolves a headcount row's `key` to a readable label for the chosen grouping. */
export function headcountKeyLabel(
  groupBy: string,
  key: string | null,
  names: { orgUnits: Map<string, string>; positions: Map<string, string> },
): string {
  if (groupBy === 'status') return statusLabel(key)
  if (key === null) return 'Unassigned'
  if (groupBy === 'org_unit') return names.orgUnits.get(key) ?? '—'
  if (groupBy === 'position') return names.positions.get(key) ?? '—'
  return key
}

/** Average tenure in years, one decimal, from the backend's day count. */
export function averageTenureYears(averageDays: number): string {
  return (averageDays / 365).toFixed(1)
}

/** A tenure bucket's count from the backend's `buckets` dict (values arrive as unknown). */
export function bucketCount(buckets: Record<string, unknown>, key: string): number {
  const value = buckets[key]
  return typeof value === 'number' ? value : Number(value ?? 0)
}

/** A leave-days figure (balance/approved arrive as 2-decimal strings) rendered to one decimal. */
export function formatDays(value: string): string {
  return Number(value).toFixed(1)
}

/** Entitlement = remaining balance + approved (taken) days, to one decimal. */
export function entitledDays(totalBalance: string, approvedDays: string): string {
  return (Number(totalBalance) + Number(approvedDays)).toFixed(1)
}

/** The `count` most recent years ending at `currentYear`, newest first, as select options. */
export function yearOptions(currentYear: number, count = 5): Array<{ value: string; label: string }> {
  return Array.from({ length: count }, (_, index) => {
    const year = currentYear - index
    return { value: String(year), label: String(year) }
  })
}

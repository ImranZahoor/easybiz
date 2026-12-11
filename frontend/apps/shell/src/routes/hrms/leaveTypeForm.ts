import type { AccrualPeriod } from '@easybiz/api-client'

/** The `accrual_period` choices the Add/Edit form offers, in API order. */
export const ACCRUAL_PERIOD_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
] as const

/**
 * A nullable decimal-as-string (accrual_rate, carryover_cap, max_balance) rendered to 1 decimal,
 * or an em dash for null/blank — the house rule that days/hours carry one decimal.
 */
export function formatDecimal(value: string | null): string {
  if (value === null || value.trim() === '') return '—'
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(1) : value
}

/** The grid's Accrual column: "1.5 / monthly", or "—" for a type that doesn't accrue. */
export function accrualLabel(rate: string, period: AccrualPeriod): string {
  if (period === 'none') return '—'
  return `${formatDecimal(rate)} / ${period}`
}

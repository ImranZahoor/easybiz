import {
  useEasybizModulesHrApiDocumentsExpiring,
  useEasybizModulesHrApiProbationEnding,
} from '@easybiz/api-client'

/**
 * Documents expiring within `withinDays` of today (inclusive) across every employee —
 * `GET /hr/documents/expiring`. Requires `hr.document.read`. `undefined` omits `within_days`
 * entirely so the backend falls back to the tenant's HR expiry-window setting.
 */
export function useDocumentsExpiring(withinDays: number | undefined) {
  return useEasybizModulesHrApiDocumentsExpiring(withinDays === undefined ? undefined : { within_days: withinDays })
}

/**
 * Employees whose probation ends within `withinDays` of today — `GET /hr/probation-ending`.
 * Requires `hr.document.read`. Each row already carries the employee's name; no separate
 * employee lookup is needed to resolve it.
 */
export function useProbationEnding(withinDays: number | undefined) {
  return useEasybizModulesHrApiProbationEnding(withinDays === undefined ? undefined : { within_days: withinDays })
}

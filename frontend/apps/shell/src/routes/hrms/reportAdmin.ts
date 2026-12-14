// Named `reportAdmin.ts` rather than `reports.ts` — this codebase's build runs on a case-insensitive
// filesystem, where `reports.ts` would collide with `Reports.tsx`'s module path (see `employeeAdmin.ts`).
import {
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizModulesHrApiHeadcountReport,
  useEasybizModulesHrApiLeaveUtilizationReport,
  useEasybizModulesHrApiTenureReport,
  useEasybizModulesHrApiTurnoverReport,
} from '@easybiz/api-client'

/** Headcount grouped by `status`, `org_unit`, or `position` — `GET /hr/reports/headcount`. */
export function useHeadcount(groupBy: string) {
  return useEasybizModulesHrApiHeadcountReport({ group_by: groupBy })
}

/** Hires/terminations/net within `[start, end]` — `GET /hr/reports/turnover`. Both dates required;
 *  the query is disabled until both are set so the backend never 422s on a missing bound. */
export function useTurnover(start: string | null, end: string | null) {
  return useEasybizModulesHrApiTurnoverReport(
    { start: start ?? '', end: end ?? '' },
    { query: { enabled: Boolean(start && end) } },
  )
}

/** Active-employee tenure stats — `GET /hr/reports/tenure`. No parameters. */
export function useTenure() {
  return useEasybizModulesHrApiTenureReport()
}

/** Per leave type: balance and approved days for `year` — `GET /hr/reports/leave-utilization`. */
export function useLeaveUtilization(year: number) {
  return useEasybizModulesHrApiLeaveUtilizationReport({ year })
}

/** Every org unit — used to resolve the headcount report's org-unit keys to names. */
export function useOrgUnits() {
  return useEasybizCoreApiCoreRoutesListOrgUnits()
}

// Named `myTeamAdmin.ts` rather than `myTeam.ts` — this codebase's build runs on a case-insensitive
// filesystem, where `myTeam.ts` would collide with `MyTeam.tsx`'s module path (see `employeeAdmin.ts`).
import { useEasybizModulesHrApiMyReports, useEasybizModulesHrApiMyReportsLeave } from '@easybiz/api-client'

/** The caller's transitive reports via the manager chain — `GET /hr/me/reports`. Manager-scoped
 *  (any employee sees their own reports); 404s quietly when the caller isn't an employee. */
export function useMyReports() {
  return useEasybizModulesHrApiMyReports({ query: { throwOnError: false, retry: false } })
}

/** Every leave request belonging to the caller's reports — `GET /hr/me/reports/leave` (all statuses,
 *  bucketed client-side into off-today / awaiting / off-next-week). Manager-scoped. */
export function useMyReportsLeave() {
  return useEasybizModulesHrApiMyReportsLeave(undefined, { query: { throwOnError: false, retry: false } })
}

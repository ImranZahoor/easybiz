// Named `accrualAdmin.ts` rather than `accrual.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `accrual.ts` would collide with `Accrual.tsx`'s module path
// (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import { useEasybizCoreApiCoreRoutesListUsers, useEasybizModulesHrApiListAccrualRuns, useEasybizModulesHrApiRunAccrual } from '@easybiz/api-client'

/** Every past accrual run, newest first — `GET /hr/leave/accrual-runs`. Requires `hr.settings.manage`. */
export function useAccrualRuns() {
  return useEasybizModulesHrApiListAccrualRuns()
}

/** Runs accrual for one leave type and period — `POST /hr/leave/accrual`. Resolves to `{granted}`. */
export function useRunAccrual() {
  return useEasybizModulesHrApiRunAccrual()
}

/**
 * Every tenant user — `GET /users`. Used to resolve a run row's `actor_id` to an email for the
 * "Run by" column. Requires `core.user.read`; pass `enabled: false` when the caller lacks it so
 * the history grid doesn't 403 on mount.
 */
export function useUsers(enabled: boolean) {
  return useEasybizCoreApiCoreRoutesListUsers({ query: { enabled } })
}

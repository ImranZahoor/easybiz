// Named `myLeaveAdmin.ts` rather than `myLeave.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `myLeave.ts` and `MyLeave.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiCancelLeave,
  useEasybizModulesHrApiCreateLeave,
  useEasybizModulesHrApiListBalances,
  useEasybizModulesHrApiListLeave,
  useEasybizModulesHrApiListLeaveTypes,
  useEasybizModulesHrApiMe,
} from '@easybiz/api-client'

/**
 * The caller's own employee record — confirms the caller is an employee before showing the
 * screen. No permission gate; 404s when they aren't (e.g. a pure-admin account). `throwOnError`/
 * `retry` are both off so that 404 settles quietly into `error` instead of crashing the screen.
 */
export function useMe() {
  return useEasybizModulesHrApiMe({ query: { throwOnError: false, retry: false } })
}

/** The caller's own balances — `GET /hr/leave/balances`, unfiltered scopes to "own" for a plain requester. */
export function useMyBalances() {
  return useEasybizModulesHrApiListBalances()
}

/** The caller's own requests — `GET /hr/leave`, unfiltered scopes to "own" for a plain requester. */
export function useMyLeaveRequests() {
  return useEasybizModulesHrApiListLeave()
}

/** Every leave type — for the request form's Select and resolving a balance's `leave_type_id` -> name — `GET /hr/leave-types`. */
export function useLeaveTypes() {
  return useEasybizModulesHrApiListLeaveTypes()
}

/**
 * Submits a leave request — `POST /hr/leave`. `employee_id` is deliberately never sent from this
 * screen: an omitted `employee_id` defaults to the caller's own employee (sending one is only
 * honored for `hr.employee.manage` callers, which this self-service screen isn't gated on).
 */
export function useCreateLeave() {
  return useEasybizModulesHrApiCreateLeave()
}

/** Cancels one of the caller's own pending/approved requests — `POST /hr/leave/{id}/cancel`. */
export function useCancelLeave() {
  return useEasybizModulesHrApiCancelLeave()
}

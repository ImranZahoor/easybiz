// Named `leaveInboxAdmin.ts` rather than `leave.ts`/`leaveInbox.ts` — this codebase's build runs
// on a case-insensitive filesystem, where either would collide with `LeaveInbox.tsx`'s module
// path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiApproveLeave,
  useEasybizModulesHrApiListBalances,
  useEasybizModulesHrApiListLeave,
  useEasybizModulesHrApiMe,
  useEasybizModulesHrApiRejectLeave,
} from '@easybiz/api-client'

/** Every pending leave request — `GET /hr/leave?status=pending`. Requires `hr.leave.read_all` (an approver). */
export function usePendingLeaveRequests() {
  return useEasybizModulesHrApiListLeave({ status: 'pending' })
}

/** Approves a pending leave request — `POST /hr/leave/{id}/approve`. 422 on a self-approval attempt. */
export function useApproveLeaveRequest() {
  return useEasybizModulesHrApiApproveLeave()
}

/** Rejects a pending leave request with a required note — `POST /hr/leave/{id}/reject`. */
export function useRejectLeaveRequest() {
  return useEasybizModulesHrApiRejectLeave()
}

/**
 * Every balance an approver can see (`hr.leave.read_all`) — `GET /hr/leave/balances`, unfiltered —
 * for the panel's over-balance check (see `balanceInfoFor` in `leaveInboxForm.ts`).
 */
export function useLeaveBalances() {
  return useEasybizModulesHrApiListBalances()
}

/**
 * The caller's own employee id, to detect their own request in the pending list (no Approve
 * button on your own row — self-approval is also blocked server-side with a 422). 404s when the
 * caller isn't an employee (e.g. a pure-HR admin account); `throwOnError`/`retry` are both off so
 * that 404 settles quietly instead of retrying or crashing the screen.
 */
export function useMyEmployeeId(): string | undefined {
  const query = useEasybizModulesHrApiMe({ query: { throwOnError: false, retry: false } })
  return query.data?.id
}

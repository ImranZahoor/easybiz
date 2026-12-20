// Named `leaveInboxAdmin.ts` rather than `leave.ts`/`leaveInbox.ts` — this codebase's build runs
// on a case-insensitive filesystem, where either would collide with `LeaveInbox.tsx`'s module
// path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiListBalances,
  useEasybizModulesHrApiListLeave,
  useEasybizModulesHrApiMe,
} from '@easybiz/api-client'
import { useActOnTask, useMyTasks } from '../../app/workflowTasks'

/** The engine request type that leave approvals run under. */
export const LEAVE_REQUEST_TYPE = 'hr.leave'

/** Every pending leave request — `GET /hr/leave?status=pending`. Requires `hr.leave.read_all` (an approver). */
export function usePendingLeaveRequests() {
  return useEasybizModulesHrApiListLeave({ status: 'pending' })
}

/** The viewer's open approval tasks for leave requests — drives the inbox/My-team action layer. */
export function useLeaveTasks() {
  return useMyTasks(LEAVE_REQUEST_TYPE)
}

/** Approve/reject hook for a leave-request task (generic workflow act). */
export function useActOnLeaveTask() {
  return useActOnTask()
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
 * button on your own row — the workflow engine also won't route a submitter their own approval
 * task, so there is nothing to act on). 404s when the caller isn't an employee (e.g. a pure-HR
 * admin account); `throwOnError`/`retry` are both off so that 404 settles quietly.
 */
export function useMyEmployeeId(): string | undefined {
  const query = useEasybizModulesHrApiMe({ query: { throwOnError: false, retry: false } })
  return query.data?.id
}

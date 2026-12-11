import type { LeaveRequestOut, LeaveStatus, LeaveTypeOut } from '@easybiz/api-client'

/**
 * `leave_type_id` -> its registered name, falling back to the raw id if the type isn't found.
 * `LeaveBalanceOut` keys by id (unlike `LeaveRequestOut`, which keys by `leave_type_code` — see
 * `leaveTypeName` in `../hrms/leaveInboxForm.ts` for that one).
 */
export function leaveTypeNameById(leaveTypes: LeaveTypeOut[], leaveTypeId: string): string {
  return leaveTypes.find((candidate) => candidate.id === leaveTypeId)?.name ?? leaveTypeId
}

/** Statuses a request can still be cancelled from — a rejected or already-cancelled request can't be. */
const CANCELLABLE_STATUSES: LeaveStatus[] = ['pending', 'approved']

/** Whether the Cancel… action shows for this (own) request — pending or approved only. */
export function canCancelRequest(request: Pick<LeaveRequestOut, 'status'>): boolean {
  return CANCELLABLE_STATUSES.includes(request.status)
}

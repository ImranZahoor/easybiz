import type { AccrualRunRowOut, LeaveTypeOut, UserOut } from '@easybiz/api-client'

/** Select options for the Run accrual form's Leave type field, in API order. */
export function leaveTypeOptions(leaveTypes: LeaveTypeOut[]): { value: string; label: string }[] {
  return leaveTypes.map((leaveType) => ({ value: leaveType.id, label: leaveType.name }))
}

/**
 * A run row's `actor_id` -> the actor's email for the grid's "Run by" column, or "—" when it's
 * unset or the user isn't in the given list (e.g. removed, or the caller lacks `core.user.read`
 * so the list came back empty). Never a raw uuid.
 */
export function runByLabel(users: UserOut[], actorId: AccrualRunRowOut['actor_id']): string {
  if (!actorId) return '—'
  return users.find((user) => user.id === actorId)?.email ?? '—'
}

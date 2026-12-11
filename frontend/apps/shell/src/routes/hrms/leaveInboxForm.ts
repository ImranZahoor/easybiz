import type { EmployeeOut, LeaveBalanceOut, LeaveRequestOut, LeaveTypeOut } from '@easybiz/api-client'
import { formatHolidayDate } from './calendarForm'
import { formatDecimal } from './leaveTypeForm'

/** `employee_id` -> "First Last", or "—" when the employee isn't in the given list (e.g. still loading). */
export function employeeName(employees: EmployeeOut[], employeeId: string): string {
  const employee = employees.find((candidate) => candidate.id === employeeId)
  return employee ? `${employee.first_name} ${employee.last_name}` : '—'
}

/** `leave_type_code` -> its registered name, falling back to the raw code if the type isn't found. */
export function leaveTypeName(leaveTypes: LeaveTypeOut[], code: string): string {
  return leaveTypes.find((candidate) => candidate.code === code)?.name ?? code
}

/** A request's working days, one decimal — reuses the leave-type grid's decimal formatter. */
export function formatWorkingDays(workingDays: string): string {
  return formatDecimal(workingDays)
}

/** `start_date`..`end_date` -> `"Mon 21 Dec – Wed 23 Dec"` (house style; weekday, no year); a
 *  single-day request (`start_date === end_date`) renders just the one date. */
export function formatLeaveDateRange(request: Pick<LeaveRequestOut, 'start_date' | 'end_date'>): string {
  const start = formatHolidayDate(request.start_date)
  if (request.start_date === request.end_date) return start
  return `${start} – ${formatHolidayDate(request.end_date)}`
}

/**
 * A half-day note for the Dates column/panel: a single-day request reads "First half"/"Second
 * half"; a multi-day request spanning a half-day at either end reads "Starts half day"/"Ends half
 * day" (joined when both apply). `null` when neither flag is set.
 */
export function halfDayNote(request: Pick<LeaveRequestOut, 'start_date' | 'end_date' | 'start_half' | 'end_half'>): string | null {
  if (request.start_date === request.end_date) {
    if (request.start_half) return 'First half'
    if (request.end_half) return 'Second half'
    return null
  }
  const notes: string[] = []
  if (request.start_half) notes.push('Starts half day')
  if (request.end_half) notes.push('Ends half day')
  return notes.length > 0 ? notes.join(' · ') : null
}

/** `created_at` -> `"Wed 9 Dec"` (house style; weekday, no year) — the grid's Requested column and the panel's Asked row. */
export function formatAskedDate(createdAt: string): string {
  return formatHolidayDate(createdAt)
}

export interface LeaveBalanceInfo {
  /** Current balance, before this request is decided. */
  before: number
  /** Balance if this request were approved (`before - working_days`). */
  after: number
  /** `after < 0` and the leave type doesn't allow a negative balance — approvable, but flagged. */
  overBalance: boolean
}

/**
 * Looks up the requester's balance for this request's leave type + year (the start date's
 * year), and projects it forward by `working_days`. Returns `null` when the leave type or a
 * matching balance row isn't found (e.g. still loading, or no balance tracked for that year) —
 * the panel renders no Balance row and no over-balance warning in that case.
 */
export function balanceInfoFor(
  request: LeaveRequestOut,
  leaveTypes: LeaveTypeOut[],
  balances: LeaveBalanceOut[],
): LeaveBalanceInfo | null {
  const leaveType = leaveTypes.find((candidate) => candidate.code === request.leave_type_code)
  if (!leaveType) return null

  const year = new Date(request.start_date).getUTCFullYear()
  const balance = balances.find(
    (candidate) => candidate.employee_id === request.employee_id && candidate.leave_type_id === leaveType.id && candidate.year === year,
  )
  if (!balance) return null

  const before = Number(balance.balance)
  const days = Number(request.working_days)
  if (!Number.isFinite(before) || !Number.isFinite(days)) return null

  const after = before - days
  return { before, after, overBalance: after < 0 && !leaveType.allow_negative }
}

import type { LeaveRequestOut, TeamMemberOut } from '@easybiz/api-client'

/** A report's display name — preferred name when set, otherwise first + last. */
export function memberFullName(member: Pick<TeamMemberOut, 'first_name' | 'last_name' | 'preferred_name'>): string {
  return member.preferred_name?.trim() || `${member.first_name} ${member.last_name}`.trim()
}

/** Whether a report sits directly under the caller (vs. further down the chain). */
export function isDirectReport(member: Pick<TeamMemberOut, 'manager_id'>, myEmployeeId: string | undefined): boolean {
  return Boolean(myEmployeeId) && member.manager_id === myEmployeeId
}

/** "Direct" / "Indirect" — the roster's relationship column + its select filter. */
export function relationshipLabel(member: Pick<TeamMemberOut, 'manager_id'>, myEmployeeId: string | undefined): string {
  return isDirectReport(member, myEmployeeId) ? 'Direct' : 'Indirect'
}

/** `YYYY-MM-DD` plus `days` calendar days, compared as UTC midnights (stable regardless of time). */
export function addDaysISO(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Whether an approved request's date range covers `dayISO` (ISO dates compare lexicographically). */
function coversDay(request: LeaveRequestOut, dayISO: string): boolean {
  return request.status === 'approved' && request.start_date <= dayISO && dayISO <= request.end_date
}

export interface TeamLeaveSummary {
  offToday: number
  awaiting: number
  offNextWeek: number
}

/**
 * The three summary-card counts from a team's leave requests, relative to `todayISO`:
 * off today (distinct reports on approved leave covering today), awaiting (pending request count),
 * and off next week (distinct reports whose approved leave starts within the next 7 days).
 */
export function summarizeTeamLeave(requests: LeaveRequestOut[], todayISO: string): TeamLeaveSummary {
  const plus7 = addDaysISO(todayISO, 7)
  const offTodayIds = new Set<string>()
  const offNextWeekIds = new Set<string>()
  let awaiting = 0
  for (const request of requests) {
    if (request.status === 'pending') awaiting += 1
    if (coversDay(request, todayISO)) offTodayIds.add(request.employee_id)
    if (request.status === 'approved' && request.start_date > todayISO && request.start_date <= plus7) {
      offNextWeekIds.add(request.employee_id)
    }
  }
  return { offToday: offTodayIds.size, awaiting, offNextWeek: offNextWeekIds.size }
}

/** A report's current and upcoming leave — not rejected/cancelled, ending today or later, soonest first. */
export function upcomingLeaveFor(requests: LeaveRequestOut[], employeeId: string, todayISO: string): LeaveRequestOut[] {
  return requests
    .filter(
      (request) =>
        request.employee_id === employeeId &&
        request.end_date >= todayISO &&
        request.status !== 'rejected' &&
        request.status !== 'cancelled',
    )
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
}

/** The team's pending requests (the "Awaiting approval" list), soonest start first. */
export function pendingRequests(requests: LeaveRequestOut[]): LeaveRequestOut[] {
  return requests.filter((request) => request.status === 'pending').sort((a, b) => a.start_date.localeCompare(b.start_date))
}

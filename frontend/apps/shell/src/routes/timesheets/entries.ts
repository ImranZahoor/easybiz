import {
  useEasybizModulesTimesheetsApiCreateEntry,
  useEasybizModulesTimesheetsApiCreateProject,
  useEasybizModulesTimesheetsApiDeleteEntry,
  useEasybizModulesTimesheetsApiListEntries,
  useEasybizModulesTimesheetsApiListProjects,
  useEasybizModulesTimesheetsApiSubmitEntry,
  useEasybizModulesTimesheetsApiUpdateEntry,
  type EntryOut,
  type EntryStatus,
} from '@easybiz/api-client'
import { useActOnTask, useMyTasks } from '../../app/workflowTasks'

/** The engine request type that timesheet-entry approvals run under. */
export const ENTRY_REQUEST_TYPE = 'timesheets.entry'

/** The `StatusChip` label for an entry's status, e.g. `"submitted"` -> `"Submitted"`. */
export function statusLabel(status: EntryStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

/** The subset of `MeOut` the policy gate needs. */
export interface Viewer {
  id: string
}

export type CanApproveResult = { ok: true } | { ok: false; reason: 'own' }

/**
 * The only **client-knowable** approval gate: an approver can't approve their
 * own entry (`entry.user.id === viewer.id`). The per-approver `approval_limit`
 * (ABAC) is NOT checked here — the frontend can't read its own limit off
 * `/auth/me`, so an over-limit entry looks approvable client-side and is only
 * caught when the server's ABAC rejects the approve mutation (see
 * `ReviewQueue`'s per-row denied-id tracking). The server is the authority
 * throughout; this is purely a UX pre-disable for the one case we *can* know.
 */
export function canApprove(entry: EntryOut, viewer: Viewer): CanApproveResult {
  if (entry.user.id === viewer.id) return { ok: false, reason: 'own' }
  return { ok: true }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-11-24"` -> `"Tue 24 Nov"` (the voice convention: short weekday + day + short month). */
export function formatWorkDate(workDate: string): string {
  const [year, month, day] = workDate.split('-').map(Number)
  if (!year || !month || !day) return workDate
  const date = new Date(Date.UTC(year, month - 1, day))
  return `${WEEKDAYS[date.getUTCDay()]} ${day} ${MONTHS[month - 1]}`
}

/** An ISO timestamp -> `"24 Nov 19:42"` (day + short month + 24h time, UTC). For history lines. */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${hours}:${minutes}`
}

/** Hours always render to one decimal place, e.g. `"7.5"`. Falls back to the raw string if unparseable. */
export function formatHours(hours: string): string {
  const parsed = Number.parseFloat(hours)
  return Number.isFinite(parsed) ? parsed.toFixed(1) : hours
}

/** Total hours across a set of entries, as a number (caller formats with `formatHours`/`toFixed`). */
export function sumHours(entries: EntryOut[]): number {
  return entries.reduce((total, entry) => total + (Number.parseFloat(entry.hours) || 0), 0)
}

/**
 * The `work_date` span of a set of entries, formatted per `formatWorkDate`, e.g.
 * `"Mon 23 Nov – Sun 29 Nov"` (single date when min === max). `null` when empty, so
 * the caller can omit the range segment entirely.
 */
export function formatWorkDateRange(entries: EntryOut[]): string | null {
  if (entries.length === 0) return null
  const dates = entries.map((entry) => entry.work_date).sort()
  const min = dates[0]!
  const max = dates[dates.length - 1]!
  return min === max ? formatWorkDate(min) : `${formatWorkDate(min)} – ${formatWorkDate(max)}`
}

/** Submitted entries awaiting this approver's decision — an approver sees all submitted entries. */
export function useReviewableEntries() {
  return useEasybizModulesTimesheetsApiListEntries({ status: 'submitted' })
}

/** The viewer's open approval tasks for timesheet entries — drives the Review queue's action layer. */
export function useReviewTasks() {
  return useMyTasks(ENTRY_REQUEST_TYPE)
}

/** Approve/reject hook for a timesheet-entry task (generic workflow act). */
export function useActOnEntryTask() {
  return useActOnTask()
}

/**
 * The count of entries awaiting this approver's decision, for the Review-queue nav badge — the
 * viewer's open workflow tasks. Fetched only when `enabled` (the caller can approve); `throwOnError`
 * keeps this background chrome fetch from ever crashing the shell. `undefined` when disabled/unloaded.
 */
export function useWaitingCount(enabled: boolean): number | undefined {
  const query = useMyTasks(ENTRY_REQUEST_TYPE, enabled)
  return enabled ? query.data?.length : undefined
}

/**
 * The viewer's own entries, across every status — `GET /api/timesheets/entries`
 * scopes by permission server-side: a user without `timesheets.entry.approve`
 * sees only entries where `user_id` is their own. No `status` filter here
 * (unlike `useReviewableEntries`) since My time shows drafts too, so the
 * viewer can submit them.
 */
export function useMyEntries() {
  return useEasybizModulesTimesheetsApiListEntries()
}

export function useCreateEntry() {
  return useEasybizModulesTimesheetsApiCreateEntry()
}

/** One week's entries (`from`..`to`, inclusive ISO dates), across every status — for the TimeGrid. */
export function useWeekEntries(fromISO: string, toISO: string) {
  return useEasybizModulesTimesheetsApiListEntries({ from: fromISO, to: toISO })
}

/** Edits a draft or rejected entry's hours — used by a TimeGrid cell's inline save. */
export function useUpdateEntry() {
  return useEasybizModulesTimesheetsApiUpdateEntry()
}

/** Deletes a draft or rejected entry — used when a TimeGrid cell is cleared back to empty. */
export function useDeleteEntry() {
  return useEasybizModulesTimesheetsApiDeleteEntry()
}

/** Submits the viewer's own draft or rejected entry for review. */
export function useSubmitEntry() {
  return useEasybizModulesTimesheetsApiSubmitEntry()
}

// --- Projects ----------------------------------------------------------------
// Co-located here (rather than in a same-named `projects.ts`) because this
// codebase's build runs on a case-insensitive filesystem, where `projects.ts`
// and the `Projects.tsx` route component collide as the same module path.

/** All projects — `GET /api/timesheets/projects` is not filtered by status or ownership. */
export function useProjects() {
  return useEasybizModulesTimesheetsApiListProjects()
}

export function useCreateProject() {
  return useEasybizModulesTimesheetsApiCreateProject()
}

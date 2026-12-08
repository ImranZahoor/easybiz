import type { EntryOut, EntryStatus } from '@easybiz/api-client'

export type CellState = 'draft' | 'submitted' | 'approved' | 'rejected' | 'empty'

export interface ProjectRef {
  id: string
  label: string
}

export interface GridCell {
  dayISO: string
  entry?: EntryOut
  hours: number
  status?: EntryStatus
  state: CellState
  /** Editable iff exactly one entry and its status is draft or rejected. */
  editable: boolean
  /** True when the (project, day) has more than one entry — summed, locked. */
  multiple: boolean
}

export interface GridRow {
  project: ProjectRef
  /** Keyed by the cell's `dayISO`, one entry per `days`. */
  cells: Record<string, GridCell>
}

export interface TimeGridModel {
  days: string[]
  rows: GridRow[]
  dayTotals: Record<string, number>
  weekTotal: number
}

/** Precedence when a day has several entries: rejected > submitted > draft > approved > empty. */
const STATE_PRECEDENCE: EntryStatus[] = ['rejected', 'submitted', 'draft', 'approved']

function stateFor(statuses: EntryStatus[]): CellState {
  for (const candidate of STATE_PRECEDENCE) {
    if (statuses.includes(candidate)) return candidate
  }
  return 'empty'
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseIso(dateISO: string): Date {
  const [year, month, day] = dateISO.split('-').map(Number)
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
}

function addDays(dateISO: string, delta: number): string {
  const date = parseIso(dateISO)
  date.setUTCDate(date.getUTCDate() + delta)
  return toIso(date)
}

/** The 7 ISO dates Mon..Sun for the week starting on `mondayISO`. */
export function weekDays(mondayISO: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(mondayISO, index))
}

/** The Monday (ISO date) of the week containing `dateISO`. */
export function mondayOf(dateISO: string): string {
  const date = parseIso(dateISO)
  const dayOfWeek = date.getUTCDay() // 0 = Sun .. 6 = Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  return addDays(dateISO, offsetToMonday)
}

/** The Monday one week before `mondayISO`. */
export function previousMonday(mondayISO: string): string {
  return addDays(mondayISO, -7)
}

/** The Monday one week after `mondayISO`. */
export function nextMonday(mondayISO: string): string {
  return addDays(mondayISO, 7)
}

function buildCell(entries: EntryOut[], projectId: string, dayISO: string): GridCell {
  const dayEntries = entries.filter((entry) => entry.project_id === projectId && entry.work_date === dayISO)

  if (dayEntries.length === 0) {
    return { dayISO, hours: 0, state: 'empty', editable: true, multiple: false }
  }

  const hours = dayEntries.reduce((total, entry) => total + (Number.parseFloat(entry.hours) || 0), 0)
  const state = stateFor(dayEntries.map((entry) => entry.status))

  if (dayEntries.length > 1) {
    return { dayISO, hours, state, editable: false, multiple: true }
  }

  const entry = dayEntries[0]!
  const editable = entry.status === 'draft' || entry.status === 'rejected'
  return { dayISO, entry, hours, status: entry.status, state, editable, multiple: false }
}

/**
 * Groups the week's entries into one row per visible project, one cell per day. A day with
 * two-or-more entries for the same project is `multiple: true` (summed, not editable); otherwise
 * the single entry drives `status`/`editable`. Day and week totals sum every cell's `hours`.
 */
export function buildTimeGrid(entries: EntryOut[], projects: ProjectRef[], mondayISO: string): TimeGridModel {
  const days = weekDays(mondayISO)

  const rows: GridRow[] = projects.map((project) => {
    const cells: Record<string, GridCell> = {}
    for (const dayISO of days) cells[dayISO] = buildCell(entries, project.id, dayISO)
    return { project, cells }
  })

  const dayTotals: Record<string, number> = {}
  for (const dayISO of days) {
    dayTotals[dayISO] = rows.reduce((total, row) => total + row.cells[dayISO]!.hours, 0)
  }

  const weekTotal = Object.values(dayTotals).reduce((total, hours) => total + hours, 0)

  return { days, rows, dayTotals, weekTotal }
}

/** A day's dominant cell state across every row, same precedence as a multi-entry cell. */
export function dayDominantState(model: TimeGridModel, dayISO: string): CellState {
  const states = model.rows.map((row) => row.cells[dayISO]?.state).filter((state): state is CellState => state !== undefined)
  for (const candidate of STATE_PRECEDENCE) {
    if (states.includes(candidate)) return candidate
  }
  return 'empty'
}

/** True iff Saturday and Sunday (the week's last two days) have no entries for any project. */
export function isWeekendEmpty(model: TimeGridModel): boolean {
  const saturday = model.days[5]
  const sunday = model.days[6]
  if (!saturday || !sunday) return false
  const isDayEmpty = (dayISO: string) => model.rows.every((row) => row.cells[dayISO]?.state === 'empty')
  return isDayEmpty(saturday) && isDayEmpty(sunday)
}

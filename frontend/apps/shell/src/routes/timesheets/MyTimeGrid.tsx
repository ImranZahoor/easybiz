import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Select, useBreakpoint, useToast, type SelectOption } from '@easybiz/ui'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { CellPanel } from './CellPanel'
import { formatWorkDate, useCreateEntry, useDeleteEntry, useProjects, useSubmitEntry, useUpdateEntry, useWeekEntries } from './entries'
import {
  buildTimeGrid,
  dayDominantState,
  isWeekendEmpty,
  mondayOf,
  nextMonday,
  previousMonday,
  weekDays,
  type CellState,
  type GridCell,
  type ProjectRef,
  type TimeGridModel,
} from './timeGridModel'

const STATE_STYLES: Record<CellState, string> = {
  approved: 'border border-ink bg-ink text-on-ink',
  rejected: 'border border-warn bg-warn-tint text-warn-ink',
  submitted: 'border border-accent-line bg-accent-wash text-ink',
  draft: 'border border-dashed border-line-strong text-ink',
  empty: 'border border-line text-muted',
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Today if it falls within `days`, else the first day — used to (re)pick the mobile selected day. */
function defaultSelectedDay(days: string[]): string {
  const today = todayIso()
  return days.includes(today) ? today : days[0]!
}

const STATE_DOT_STYLES: Record<CellState, string> = {
  approved: 'bg-ink',
  rejected: 'bg-warn',
  submitted: 'bg-accent-line',
  draft: 'bg-line-strong',
  empty: 'bg-line',
}

/**
 * A cell's hours at stored precision (the backend keeps up to 2 decimals), never lossy:
 * 8 → "8.0", 7.5 → "7.5", 3.25 → "3.25". `0` → "" (empty cell). Rendering `toFixed(1)` here
 * would both mis-display a 2-decimal entry and make a plain Tab-through look "changed".
 */
function formatCellHours(hours: number): string {
  if (hours <= 0) return ''
  return hours.toFixed(2).replace(/(\.\d)0$/, '$1')
}

/** Tiny corner affordance opening a cell's note/detail SidePanel — omitted for empty cells. */
function CellDetailButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label="Entry details"
      onClick={onOpen}
      className="absolute -left-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-line bg-surface text-[9px] leading-none text-muted hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent-line"
    >
      ⋯
    </button>
  )
}

interface GridCellInputProps {
  project: ProjectRef
  dayISO: string
  cell: GridCell
  onSave: (project: ProjectRef, dayISO: string, cell: GridCell, text: string) => void
  onOpenDetail: () => void
  /** Tablet condensed matrix: tighter padding/text. Default false (desktop + mobile cards). */
  condensed?: boolean
}

/**
 * A single editable hours cell — keeps its own text buffer so typing isn't clobbered by a
 * refetch, and only commits (create/update/delete) on blur. The note/detail SidePanel attaches
 * via the corner `CellDetailButton`, shown once an entry exists (empty cells get none).
 */
function GridCellInput({ project, dayISO, cell, onSave, onOpenDetail, condensed = false }: GridCellInputProps) {
  const [text, setText] = useState(formatCellHours(cell.hours))

  useEffect(() => {
    setText(formatCellHours(cell.hours))
  }, [cell.hours, cell.entry?.id])

  const label = `Hours for ${project.label} on ${formatWorkDate(dayISO)}`

  return (
    <div className="relative">
      {cell.entry && <CellDetailButton onOpen={onOpenDetail} />}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onSave(project, dayISO, cell, text)}
        className={`w-full rounded-md text-right font-mono text-data-number focus:outline-none focus:ring-2 focus:ring-accent-line ${condensed ? 'px-1.5 py-1 text-small' : 'px-2 py-1.5'} ${STATE_STYLES[cell.state]}`}
      />
    </div>
  )
}

function LockedCell({
  cell,
  onOpenDetail,
  condensed = false,
}: {
  cell: GridCell
  onOpenDetail: () => void
  condensed?: boolean
}) {
  const label = cell.multiple ? `${formatCellHours(cell.hours)} (multiple entries)` : formatCellHours(cell.hours)
  return (
    <div className="relative">
      <CellDetailButton onOpen={onOpenDetail} />
      <div
        className={`flex items-center justify-end rounded-md text-right font-mono text-data-number ${
          condensed ? 'h-[var(--size-control-sm)] px-1.5 text-small' : 'h-[var(--size-control-md)] px-2'
        } ${STATE_STYLES[cell.state]}`}
      >
        {label}
      </div>
    </div>
  )
}

interface DayPillsProps {
  days: string[]
  model: TimeGridModel
  selectedDay: string
  onSelect: (dayISO: string) => void
}

/** Mobile week nav: one pill per day — weekday, date, day total, and a dominant-state dot. */
function DayPills({ days, model, selectedDay, onSelect }: DayPillsProps) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Day">
      {days.map((dayISO) => {
        const active = dayISO === selectedDay
        const [weekday, date] = formatWorkDate(dayISO).split(' ')
        const total = model.dayTotals[dayISO] ?? 0
        const dominant = dayDominantState(model, dayISO)
        return (
          <button
            key={dayISO}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`Select ${formatWorkDate(dayISO)}`}
            onClick={() => onSelect(dayISO)}
            className={`flex min-w-[3.5rem] flex-col items-center gap-1 rounded-md border px-2 py-1.5 ${
              active ? 'border-accent-line bg-accent-wash text-ink' : 'border-line text-muted'
            }`}
          >
            <span className="text-label font-bold uppercase">{weekday}</span>
            <span className="text-body-strong font-semibold text-ink">{date}</span>
            <span className="font-mono text-data-number">{total > 0 ? total.toFixed(1) : '–'}</span>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_DOT_STYLES[dominant]}`} />
          </button>
        )
      })}
    </div>
  )
}

interface DayCardsProps {
  model: TimeGridModel
  selectedDay: string
  onSave: (project: ProjectRef, dayISO: string, cell: GridCell, text: string) => void
  onOpenDetail: (project: ProjectRef, dayISO: string, cell: GridCell) => void
}

/** Mobile detail: one card per visible project for the selected day — the same hours input/lock as the grid. */
function DayCards({ model, selectedDay, onSave, onOpenDetail }: DayCardsProps) {
  if (model.rows.length === 0) {
    return <p className="px-1 py-4 text-center text-body text-muted">No projects logged this week — add one above.</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {model.rows.map((row) => {
        const cell = row.cells[selectedDay]!
        return (
          <div key={row.project.id} className="flex items-center justify-between gap-3 rounded-md border border-line p-3">
            <span className="min-w-0 flex-1 truncate font-mono text-data-number text-ink">{row.project.label}</span>
            <div className="w-24 shrink-0">
              {cell.editable ? (
                <GridCellInput
                  project={row.project}
                  dayISO={selectedDay}
                  cell={cell}
                  onSave={onSave}
                  onOpenDetail={() => onOpenDetail(row.project, selectedDay, cell)}
                />
              ) : (
                <LockedCell cell={cell} onOpenDetail={() => onOpenDetail(row.project, selectedDay, cell)} />
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

interface PanelCell {
  project: ProjectRef
  dayISO: string
  entry: EntryOut | null
  entries?: EntryOut[]
}

/**
 * My time's weekly matrix: rows = projects, columns = Mon..Sun + Total. Drafts/rejected cells
 * save inline on blur (create/update/delete); submitted/approved/multiple cells are read-only.
 * Every cell with an entry also opens a `CellPanel` (note + submit) via its corner affordance.
 */
export function MyTimeGrid() {
  const toast = useToast()
  const breakpoint = useBreakpoint()
  const condensed = breakpoint === 'tablet'
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayIso()))
  const [addedProjectIds, setAddedProjectIds] = useState<string[]>([])
  const [addingRow, setAddingRow] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [panelCell, setPanelCell] = useState<PanelCell | null>(null)
  const [selectedDay, setSelectedDay] = useState<string>(() => defaultSelectedDay(weekDays(mondayOf(todayIso()))))
  const [showWeekend, setShowWeekend] = useState(false)

  const days = useMemo(() => weekDays(weekStart), [weekStart])
  const { data: entriesData, isLoading, refetch } = useWeekEntries(days[0]!, days[6]!)
  const { data: projectsData } = useProjects()

  // The selected mobile day is an ISO date, so it doesn't survive a week change. Clamp it to the
  // current week DURING render — a cached-week back-nav resolves data synchronously, so relying on
  // the post-commit effect alone would render a stale day against the new model (undefined cell →
  // crash). The effect only persists the clamp back into state so pill selections stick.
  const activeDay = days.includes(selectedDay) ? selectedDay : defaultSelectedDay(days)
  useEffect(() => {
    if (activeDay !== selectedDay) setSelectedDay(activeDay)
  }, [activeDay, selectedDay])

  const createEntry = useCreateEntry()
  const updateEntry = useUpdateEntry()
  const deleteEntry = useDeleteEntry()
  const submitEntry = useSubmitEntry()

  const entries = entriesData ?? []
  const projects = projectsData ?? []

  const visibleProjects = useMemo<ProjectRef[]>(() => {
    const byId = new Map<string, ProjectRef>()
    for (const entry of entries) {
      if (!byId.has(entry.project_id)) byId.set(entry.project_id, { id: entry.project_id, label: entry.project.label })
    }
    for (const id of addedProjectIds) {
      if (byId.has(id)) continue
      const project = projects.find((candidate) => candidate.id === id)
      if (project) byId.set(id, { id: project.id, label: `${project.code} — ${project.name}` })
    }
    return Array.from(byId.values())
  }, [entries, addedProjectIds, projects])

  const model = useMemo(() => buildTimeGrid(entries, visibleProjects, weekStart), [entries, visibleProjects, weekStart])

  // Tablet condensed matrix only: hide an all-empty Sat+Sun pair behind "Show weekend" — a
  // non-empty weekend is never hidden, and desktop/mobile always see every day.
  const weekendEmpty = useMemo(() => isWeekendEmpty(model), [model])
  const visibleDays = condensed && weekendEmpty && !showWeekend ? model.days.slice(0, 5) : model.days

  const draftCells = useMemo(
    () =>
      model.rows.flatMap((row) => model.days.map((dayISO) => ({ project: row.project, cell: row.cells[dayISO]! }))).filter(
        ({ cell }) => cell.entry?.status === 'draft',
      ),
    [model],
  )

  const rejectedCells = useMemo(
    () =>
      model.rows.flatMap((row) => model.days.map((dayISO) => ({ project: row.project, cell: row.cells[dayISO]! }))).filter(
        ({ cell }) => cell.entry?.status === 'rejected',
      ),
    [model],
  )

  const addableOptions: SelectOption[] = projects
    .filter((project) => project.is_active && !visibleProjects.some((visible) => visible.id === project.id))
    .map((project) => ({ value: project.id, label: `${project.code} — ${project.name}` }))

  /** Opens the cell's note/detail panel — a `multiple` cell lists its raw entries read-only. */
  function openCellPanel(project: ProjectRef, dayISO: string, cell: GridCell) {
    if (cell.multiple) {
      const cellEntries = entries.filter((entry) => entry.project_id === project.id && entry.work_date === dayISO)
      setPanelCell({ project, dayISO, entry: null, entries: cellEntries })
    } else {
      setPanelCell({ project, dayISO, entry: cell.entry ?? null })
    }
  }

  function handleMutationError(error: unknown) {
    if (error instanceof ApiError && error.status === 422) {
      toast.error('Enter hours as a number, e.g. 7.5')
    } else {
      toast.error("Couldn't save entry")
    }
  }

  async function saveCell(project: ProjectRef, dayISO: string, cell: GridCell, text: string) {
    const trimmed = text.trim()
    const parsed = trimmed === '' ? 0 : Number.parseFloat(trimmed)
    if (Number.isNaN(parsed)) {
      toast.error('Enter hours as a number, e.g. 7.5')
      return
    }
    // Compare the buffer to the cell's own stored-precision display, so a plain Tab-through
    // (or any no-op blur) never fires a mutation — and a 2-decimal entry isn't rounded away.
    if (trimmed === formatCellHours(cell.hours)) return

    try {
      if (parsed <= 0) {
        // Clearing only removes a draft; a rejected cell is editable but can't be inline-deleted.
        if (cell.entry?.status === 'draft') {
          await deleteEntry.mutateAsync({ entryId: cell.entry.id })
          await refetch()
        }
        return
      }
      if (cell.entry) {
        await updateEntry.mutateAsync({ entryId: cell.entry.id, data: { hours: parsed } })
      } else {
        await createEntry.mutateAsync({ data: { project_id: project.id, work_date: dayISO, hours: parsed } })
      }
      await refetch()
    } catch (error) {
      handleMutationError(error)
    }
  }

  async function handleSubmitDrafts() {
    if (submitting || draftCells.length === 0) return
    setSubmitting(true)
    try {
      const results = await Promise.allSettled(
        draftCells.map(({ cell }) => submitEntry.mutateAsync({ entryId: cell.entry!.id })),
      )
      const failed = results.filter((result) => result.status === 'rejected').length
      const succeeded = results.length - failed
      if (failed === 0) {
        toast.success(`Submitted ${succeeded} ${succeeded === 1 ? 'draft' : 'drafts'}`)
      } else {
        toast.warning(`Submitted ${succeeded}, ${failed} failed`)
      }
      await refetch()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" aria-label="Previous week" onClick={() => setWeekStart(previousMonday(weekStart))}>
            ‹
          </Button>
          <span className="text-body-strong font-semibold text-ink">
            {formatWorkDate(days[0]!)} – {formatWorkDate(days[6]!)}
          </span>
          <Button variant="ghost" size="sm" aria-label="Next week" onClick={() => setWeekStart(nextMonday(weekStart))}>
            ›
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {condensed && weekendEmpty && (
            <Checkbox label="Show weekend" checked={showWeekend} onCheckedChange={(checked) => setShowWeekend(checked === true)} />
          )}
          <Can permission="timesheets.entry.create">
            {addingRow ? (
              <Select
                aria-label="Add project row"
                options={addableOptions}
                onValueChange={(value) => {
                  setAddedProjectIds((ids) => [...ids, value])
                  setAddingRow(false)
                }}
                placeholder="Choose a project"
                className="w-full sm:w-56"
              />
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setAddingRow(true)} disabled={addableOptions.length === 0}>
                Add project row
              </Button>
            )}
          </Can>
          <Button variant="primary" size="sm" loading={submitting} disabled={draftCells.length === 0} onClick={handleSubmitDrafts}>
            Submit {draftCells.length} {draftCells.length === 1 ? 'draft' : 'drafts'}
          </Button>
        </div>
      </div>

      {rejectedCells.length > 0 && (
        <Alert variant="warn" title="Rejected entries need attention">
          <ul className="flex flex-col gap-1">
            {rejectedCells.map(({ project, cell }) => (
              <li key={cell.entry!.id}>
                {project.label} · {formatWorkDate(cell.dayISO)} was rejected
                {cell.entry!.note ? ` — ${cell.entry!.note}` : ''}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {breakpoint === 'mobile' ? (
        isLoading ? (
          <p className="px-1 py-4 text-center text-body text-muted">Loading…</p>
        ) : (
          <div className="flex flex-col gap-3">
            <DayPills days={model.days} model={model} selectedDay={activeDay} onSelect={setSelectedDay} />
            <DayCards model={model} selectedDay={activeDay} onSave={saveCell} onOpenDetail={openCellPanel} />
          </div>
        )
      ) : (
        <div className="w-full overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full border-collapse text-body">
            <thead className="bg-surface-subtle">
              <tr className="border-b border-line text-left">
                <th
                  scope="col"
                  className={`h-[var(--size-row-min)] font-bold uppercase text-muted ${condensed ? 'px-1 text-small' : 'px-2 text-label'}`}
                >
                  Project
                </th>
                {visibleDays.map((dayISO) => (
                  <th
                    key={dayISO}
                    scope="col"
                    className={`h-[var(--size-row-min)] text-right font-bold uppercase text-muted ${condensed ? 'px-1 text-small' : 'px-2 text-label'}`}
                  >
                    {formatWorkDate(dayISO).slice(0, 3)}
                  </th>
                ))}
                <th
                  scope="col"
                  className={`h-[var(--size-row-min)] text-right font-bold uppercase text-muted ${condensed ? 'px-1 text-small' : 'px-2 text-label'}`}
                >
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={visibleDays.length + 2} className="px-2 py-4 text-center text-body text-muted">
                    Loading…
                  </td>
                </tr>
              ) : model.rows.length === 0 ? (
                <tr>
                  <td colSpan={visibleDays.length + 2} className="px-2 py-4 text-center text-body text-muted">
                    No projects logged this week — add one above.
                  </td>
                </tr>
              ) : (
                model.rows.map((row) => {
                  const rowTotal = model.days.reduce((total, dayISO) => total + row.cells[dayISO]!.hours, 0)
                  return (
                    <tr key={row.project.id} className="h-[var(--size-row-min)]">
                      <td className={`font-mono text-data-number text-ink ${condensed ? 'px-1 py-1 text-small' : 'px-2 py-1.5'}`}>
                        {row.project.label}
                      </td>
                      {visibleDays.map((dayISO) => {
                        const cell = row.cells[dayISO]!
                        return (
                          <td key={dayISO} className={condensed ? 'px-1 py-1' : 'px-2 py-1.5'}>
                            {cell.editable ? (
                              <GridCellInput
                                project={row.project}
                                dayISO={dayISO}
                                cell={cell}
                                onSave={saveCell}
                                onOpenDetail={() => openCellPanel(row.project, dayISO, cell)}
                                condensed={condensed}
                              />
                            ) : (
                              <LockedCell
                                cell={cell}
                                onOpenDetail={() => openCellPanel(row.project, dayISO, cell)}
                                condensed={condensed}
                              />
                            )}
                          </td>
                        )
                      })}
                      <td
                        className={`text-right font-mono text-data-number font-semibold text-ink ${condensed ? 'px-1 py-1 text-small' : 'px-2 py-1.5'}`}
                      >
                        {rowTotal.toFixed(1)}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
            {model.rows.length > 0 && (
              <tfoot>
                <tr className="h-[var(--size-row-min)] border-t border-line">
                  <td className={`font-bold uppercase text-muted ${condensed ? 'px-1 text-small' : 'px-2 text-label'}`}>Day total</td>
                  {visibleDays.map((dayISO) => (
                    <td
                      key={dayISO}
                      className={`text-right font-mono text-data-number font-semibold text-ink ${condensed ? 'px-1 py-1 text-small' : 'px-2 py-1.5'}`}
                    >
                      {model.dayTotals[dayISO]!.toFixed(1)}
                    </td>
                  ))}
                  <td
                    className={`text-right font-mono text-data-number font-bold text-ink ${condensed ? 'px-1 py-1 text-small' : 'px-2 py-1.5'}`}
                  >
                    {model.weekTotal.toFixed(1)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      <CellPanel
        open={panelCell !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPanelCell(null)
        }}
        project={panelCell?.project ?? { id: '', label: '' }}
        dayISO={panelCell?.dayISO ?? ''}
        entry={panelCell?.entry ?? null}
        entries={panelCell?.entries}
        onSaved={() => void refetch()}
      />
    </div>
  )
}

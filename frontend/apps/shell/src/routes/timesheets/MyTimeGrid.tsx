import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Select, useToast, type SelectOption } from '@easybiz/ui'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { CellPanel } from './CellPanel'
import { formatWorkDate, useCreateEntry, useDeleteEntry, useProjects, useSubmitEntry, useUpdateEntry, useWeekEntries } from './entries'
import {
  buildTimeGrid,
  mondayOf,
  nextMonday,
  previousMonday,
  weekDays,
  type CellState,
  type GridCell,
  type ProjectRef,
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
}

/**
 * A single editable hours cell — keeps its own text buffer so typing isn't clobbered by a
 * refetch, and only commits (create/update/delete) on blur. The note/detail SidePanel attaches
 * via the corner `CellDetailButton`, shown once an entry exists (empty cells get none).
 */
function GridCellInput({ project, dayISO, cell, onSave, onOpenDetail }: GridCellInputProps) {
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
        className={`w-full rounded-md px-2 py-1.5 text-right font-mono text-data-number focus:outline-none focus:ring-2 focus:ring-accent-line ${STATE_STYLES[cell.state]}`}
      />
    </div>
  )
}

function LockedCell({ cell, onOpenDetail }: { cell: GridCell; onOpenDetail: () => void }) {
  const label = cell.multiple ? `${formatCellHours(cell.hours)} (multiple entries)` : formatCellHours(cell.hours)
  return (
    <div className="relative">
      <CellDetailButton onOpen={onOpenDetail} />
      <div
        className={`flex h-[var(--size-control-md)] items-center justify-end rounded-md px-2 text-right font-mono text-data-number ${STATE_STYLES[cell.state]}`}
      >
        {label}
      </div>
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
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayIso()))
  const [addedProjectIds, setAddedProjectIds] = useState<string[]>([])
  const [addingRow, setAddingRow] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [panelCell, setPanelCell] = useState<PanelCell | null>(null)

  const days = useMemo(() => weekDays(weekStart), [weekStart])
  const { data: entriesData, isLoading, refetch } = useWeekEntries(days[0]!, days[6]!)
  const { data: projectsData } = useProjects()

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
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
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
        <div className="flex items-center gap-2">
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
                className="w-56"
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

      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-body">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="h-[var(--size-row-min)] px-2 text-label font-bold uppercase text-muted">
                Project
              </th>
              {days.map((dayISO) => (
                <th key={dayISO} scope="col" className="h-[var(--size-row-min)] px-2 text-right text-label font-bold uppercase text-muted">
                  {formatWorkDate(dayISO).slice(0, 3)}
                </th>
              ))}
              <th scope="col" className="h-[var(--size-row-min)] px-2 text-right text-label font-bold uppercase text-muted">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={days.length + 2} className="px-2 py-4 text-center text-body text-muted">
                  Loading…
                </td>
              </tr>
            ) : model.rows.length === 0 ? (
              <tr>
                <td colSpan={days.length + 2} className="px-2 py-4 text-center text-body text-muted">
                  No projects logged this week — add one above.
                </td>
              </tr>
            ) : (
              model.rows.map((row) => {
                const rowTotal = model.days.reduce((total, dayISO) => total + row.cells[dayISO]!.hours, 0)
                return (
                  <tr key={row.project.id} className="h-[var(--size-row-min)]">
                    <td className="px-2 py-1.5 font-mono text-data-number text-ink">{row.project.label}</td>
                    {model.days.map((dayISO) => {
                      const cell = row.cells[dayISO]!
                      return (
                        <td key={dayISO} className="px-2 py-1.5">
                          {cell.editable ? (
                            <GridCellInput
                              project={row.project}
                              dayISO={dayISO}
                              cell={cell}
                              onSave={saveCell}
                              onOpenDetail={() => openCellPanel(row.project, dayISO, cell)}
                            />
                          ) : (
                            <LockedCell cell={cell} onOpenDetail={() => openCellPanel(row.project, dayISO, cell)} />
                          )}
                        </td>
                      )
                    })}
                    <td className="px-2 py-1.5 text-right font-mono text-data-number font-semibold text-ink">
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
                <td className="px-2 py-1.5 text-label font-bold uppercase text-muted">Day total</td>
                {model.days.map((dayISO) => (
                  <td key={dayISO} className="px-2 py-1.5 text-right font-mono text-data-number font-semibold text-ink">
                    {model.dayTotals[dayISO]!.toFixed(1)}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right font-mono text-data-number font-bold text-ink">
                  {model.weekTotal.toFixed(1)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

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

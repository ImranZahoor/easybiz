import { useMemo, useState } from 'react'
import { Button, DataGrid, Input, PageHeader, StatusChip, type DataGridColumn } from '@easybiz/ui'
import type { EntryOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { formatHours, formatWorkDate, projectCodeFor, useMyEntries, useProjects, useSubmitEntry } from './entries'
import { LogEntryDialog } from './LogEntryDialog'

/**
 * The viewer's own time entries: log a new one (always created as a DRAFT),
 * and submit a draft for review. `EntryOut.project_id` is the project's
 * UUID, not its human code — the projects list is fetched here too so the
 * table (and the Log-time dialog's project Select) can show the code.
 */
export function MyTime() {
  const { data, isLoading, refetch } = useMyEntries()
  const { data: projectsData } = useProjects()
  const submitEntry = useSubmitEntry()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [submittingId, setSubmittingId] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const entries = data ?? []
  const projects = projectsData ?? []

  async function handleSubmit(entryId: string) {
    // Guard against a fast double-click firing two concurrent submits for the same row.
    if (submittingId) return
    setSubmittingId(entryId)
    try {
      await submitEntry.mutateAsync({ entryId })
      await refetch()
    } finally {
      setSubmittingId(null)
    }
  }

  const columns = useMemo<DataGridColumn<EntryOut>[]>(
    () => [
      {
        id: 'project',
        header: 'Project',
        mono: true,
        sortable: true,
        sortValue: (entry) => projectCodeFor(entry.project_id, projects),
        filterValue: (entry) => projectCodeFor(entry.project_id, projects),
        cell: (entry) => projectCodeFor(entry.project_id, projects),
      },
      {
        id: 'date',
        header: 'Date',
        sortable: true,
        sortValue: (entry) => entry.work_date,
        cell: (entry) => formatWorkDate(entry.work_date),
      },
      {
        id: 'hours',
        header: 'Hours',
        mono: true,
        align: 'right',
        sortable: true,
        sortValue: (entry) => Number(entry.hours),
        cell: (entry) => formatHours(entry.hours),
      },
      {
        id: 'note',
        header: 'Note',
        filterValue: (entry) => entry.note || '',
        cell: (entry) => entry.note || '—',
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (entry) => entry.status,
        cell: (entry) => <StatusChip status={entry.status} />,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (entry) =>
          entry.status === 'draft' ? (
            <Button
              variant="secondary"
              size="sm"
              loading={submittingId === entry.id}
              onClick={() => handleSubmit(entry.id)}
            >
              Submit
            </Button>
          ) : null,
      },
    ],
    [projects, submittingId],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={['Timesheets', 'My time']}
        title="My time"
        actions={
          <Can permission="timesheets.entry.create">
            <Button onClick={() => setDialogOpen(true)}>Log time</Button>
          </Can>
        }
      />

      <div className="flex justify-end">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter by project or note"
          aria-label="Filter time entries"
          className="max-w-xs"
        />
      </div>

      <DataGrid
        columns={columns}
        rows={entries}
        rowKey={(entry) => entry.id}
        loading={isLoading}
        globalFilter={filter}
        emptyLabel="No time logged yet"
      />

      <LogEntryDialog open={dialogOpen} onOpenChange={setDialogOpen} projects={projects} onCreated={refetch} />
    </div>
  )
}

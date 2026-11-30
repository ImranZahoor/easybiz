import { useState } from 'react'
import { Button, DataTable, PageHeader, StatusChip, type DataTableColumn } from '@easybiz/ui'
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

  const columns: DataTableColumn<EntryOut>[] = [
    {
      key: 'project',
      header: 'Project',
      mono: true,
      render: (entry) => projectCodeFor(entry.project_id, projects),
    },
    { key: 'date', header: 'Date', render: (entry) => formatWorkDate(entry.work_date) },
    { key: 'hours', header: 'Hours', mono: true, align: 'right', render: (entry) => formatHours(entry.hours) },
    { key: 'note', header: 'Note', render: (entry) => entry.note || '—' },
    { key: 'status', header: 'Status', render: (entry) => <StatusChip status={entry.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (entry) =>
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
  ]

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

      <DataTable
        columns={columns}
        rows={entries}
        rowKey={(entry) => entry.id}
        loading={isLoading}
        emptyLabel="No time logged yet"
      />

      <LogEntryDialog open={dialogOpen} onOpenChange={setDialogOpen} projects={projects} onCreated={refetch} />
    </div>
  )
}

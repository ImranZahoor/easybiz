import { useMemo, useState } from 'react'
import { Button, DataGrid, Input, PageHeader, type DataGridColumn } from '@easybiz/ui'
import type { ProjectOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { NewProjectDialog } from './NewProjectDialog'
import { useProjects } from './entries'

/** All projects, with an "Add project" action for users who can manage them. */
export function Projects() {
  const { data, isLoading, refetch } = useProjects()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [filter, setFilter] = useState('')

  const projects = data ?? []

  const columns = useMemo<DataGridColumn<ProjectOut>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        mono: true,
        sortable: true,
        sortValue: (project) => project.code,
        filterValue: (project) => project.code,
        cell: (project) => project.code,
      },
      {
        id: 'name',
        header: 'Name',
        sortable: true,
        sortValue: (project) => project.name,
        filterValue: (project) => project.name,
        cell: (project) => project.name,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (project) => (project.is_active ? 'Active' : 'Inactive'),
        cell: (project) => (
          <span className={project.is_active ? 'text-ink' : 'text-muted'}>
            {project.is_active ? 'Active' : 'Inactive'}
          </span>
        ),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={['Timesheets', 'Projects']}
        title="Projects"
        actions={
          <Can permission="timesheets.project.manage">
            <Button onClick={() => setDialogOpen(true)}>Add project</Button>
          </Can>
        }
      />

      <div className="flex justify-end">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter by code or name"
          aria-label="Filter projects"
          className="max-w-xs"
        />
      </div>

      <DataGrid
        columns={columns}
        rows={projects}
        rowKey={(project) => project.id}
        loading={isLoading}
        globalFilter={filter}
        emptyLabel="No projects yet"
      />

      <NewProjectDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={refetch} />
    </div>
  )
}

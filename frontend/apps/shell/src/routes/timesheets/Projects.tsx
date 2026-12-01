import { useMemo, useState } from 'react'
import { Button, DataGrid, PageHeader, type DataGridColumn } from '@easybiz/ui'
import type { ProjectOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { NewProjectDialog } from './NewProjectDialog'
import { useProjects } from './entries'

/** All projects, with an "Add project" action for users who can manage them. */
export function Projects() {
  const { data, isLoading, refetch } = useProjects()
  const [dialogOpen, setDialogOpen] = useState(false)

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
        filter: 'text',
        cell: (project) => project.code,
      },
      {
        id: 'name',
        header: 'Name',
        sortable: true,
        sortValue: (project) => project.name,
        filterValue: (project) => project.name,
        filter: 'text',
        cell: (project) => project.name,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (project) => (project.is_active ? 'Active' : 'Inactive'),
        filterValue: (project) => (project.is_active ? 'Active' : 'Inactive'),
        filter: 'select',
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
      <PageHeader breadcrumb={['Timesheets', 'Projects']} title="Projects" />

      <DataGrid
        columns={columns}
        rows={projects}
        rowKey={(project) => project.id}
        loading={isLoading}
        searchPlaceholder="Filter by code or name"
        actions={
          <Can permission="timesheets.project.manage">
            <Button onClick={() => setDialogOpen(true)}>Add project</Button>
          </Can>
        }
        emptyLabel="No projects yet"
      />

      <NewProjectDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={refetch} />
    </div>
  )
}

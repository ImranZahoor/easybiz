import { useState } from 'react'
import { Button, DataTable, PageHeader, type DataTableColumn } from '@easybiz/ui'
import type { ProjectOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import { NewProjectDialog } from './NewProjectDialog'
import { useProjects } from './entries'

/** All projects, with an "Add project" action for users who can manage them. */
export function Projects() {
  const { data, isLoading, refetch } = useProjects()
  const [dialogOpen, setDialogOpen] = useState(false)

  const projects = data ?? []

  const columns: DataTableColumn<ProjectOut>[] = [
    { key: 'code', header: 'Code', mono: true, render: (project) => project.code },
    { key: 'name', header: 'Name', render: (project) => project.name },
    {
      key: 'status',
      header: 'Status',
      render: (project) => (
        <span className={project.is_active ? 'text-ink' : 'text-muted'}>
          {project.is_active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
  ]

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

      <DataTable
        columns={columns}
        rows={projects}
        rowKey={(project) => project.id}
        loading={isLoading}
        emptyLabel="No projects yet"
      />

      <NewProjectDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={refetch} />
    </div>
  )
}

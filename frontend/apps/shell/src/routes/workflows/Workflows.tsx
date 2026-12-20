import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import type { DefinitionOut } from '@easybiz/api-client'
import { useWorkflowDefinitions } from './workflowAdmin'

/**
 * Workflow definitions admin: every approval workflow for the tenant. Row click opens the
 * full-page editor; "New workflow" starts a blank one. Create/edit/delete all live in the editor.
 */
export function Workflows() {
  const navigate = useNavigate()
  const { data, isLoading } = useWorkflowDefinitions()
  const definitions = data ?? []

  const columns = useMemo<DataGridColumn<DefinitionOut>[]>(
    () => [
      {
        id: 'request_type',
        header: 'Request type',
        mono: true,
        cell: (def) => def.request_type,
        sortable: true,
        sortValue: (def) => def.request_type,
        filterValue: (def) => def.request_type,
        filter: 'text',
      },
      {
        id: 'name',
        header: 'Name',
        cell: (def) => def.name,
        sortable: true,
        sortValue: (def) => def.name,
        filterValue: (def) => def.name,
        filter: 'text',
      },
      {
        id: 'steps',
        header: 'Steps',
        align: 'right',
        cell: (def) => def.steps.length,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (def) => (
          <span className={def.is_active ? 'text-body' : 'text-muted'}>
            {def.is_active ? 'Active' : 'Inactive'}
          </span>
        ),
        filterValue: (def) => (def.is_active ? 'Active' : 'Inactive'),
        filter: 'select',
      },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Company', 'Workflows']} title="Workflows" count={definitions.length}>
      <DataGrid
        columns={columns}
        rows={definitions}
        rowKey={(def) => def.id}
        loading={isLoading}
        onRowClick={(def) => navigate(`/workflows/${def.id}`)}
        searchPlaceholder="Filter by request type or name"
        emptyLabel="No workflows yet"
        actions={<Button onClick={() => navigate('/workflows/new')}>New workflow</Button>}
      />
    </PageLayout>
  )
}

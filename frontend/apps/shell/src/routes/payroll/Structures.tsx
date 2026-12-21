import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type StructureOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useStructures } from './payrollAdmin'

export function Structures() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.structure.manage')
  const { data, isLoading } = useStructures()
  const structures = data ?? []

  const columns = useMemo<DataGridColumn<StructureOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (s) => s.code, cell: (s) => s.code },
      { id: 'name', header: 'Name', filter: 'text', filterValue: (s) => s.name, cell: (s) => <span className="font-semibold text-ink">{s.name}</span> },
      { id: 'components', header: 'Components', align: 'right', cell: (s) => s.components.length },
      { id: 'from', header: 'Effective', cell: (s) => s.effective_from },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Salary structures']} title="Salary structures" count={structures.length}>
      <DataGrid
        columns={columns}
        rows={structures}
        rowKey={(s) => s.id}
        loading={isLoading}
        onRowClick={(s) => navigate(`/payroll/structures/${s.id}`)}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={() => navigate('/payroll/structures/new')}>New structure</Button> : undefined}
        pageSize={12}
        emptyLabel="No salary structures yet"
      />
    </PageLayout>
  )
}

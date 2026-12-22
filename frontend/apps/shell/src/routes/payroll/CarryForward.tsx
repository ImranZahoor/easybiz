import { useMemo } from 'react'
import { Badge, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { useEasybizModulesHrApiListEmployees, type CarryForwardOut } from '@easybiz/api-client'
import { useCarryForward } from './payrollAdmin'

export function CarryForward() {
  const { data, isLoading } = useCarryForward()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()

  const rows = data ?? []
  const employeeName = useMemo(
    () => new Map((employeesData ?? []).map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employeesData],
  )

  const columns = useMemo<DataGridColumn<CarryForwardOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (r) => employeeName.get(r.employee_id) ?? r.employee_id, cell: (r) => <span className="font-semibold text-ink">{employeeName.get(r.employee_id) ?? r.employee_id}</span> },
      { id: 'component', header: 'Deduction', cell: (r) => r.component_code },
      { id: 'original', header: 'Deferred', align: 'right', mono: true, cell: (r) => r.original_amount },
      { id: 'balance', header: 'Outstanding', align: 'right', mono: true, cell: (r) => r.balance },
      { id: 'status', header: 'Status', cell: (r) => <Badge>{r.status}</Badge> },
    ],
    [employeeName],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Carry-forward']} title="Carry-forward" count={rows.length}>
      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Filter by employee"
        pageSize={12}
        emptyLabel="No outstanding carry-forward"
      />
    </PageLayout>
  )
}

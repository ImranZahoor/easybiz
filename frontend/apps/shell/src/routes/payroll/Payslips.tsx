import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { useEasybizModulesHrApiListEmployees, type PayslipOut } from '@easybiz/api-client'
import { usePayslips } from './payrollAdmin'

export function Payslips() {
  const navigate = useNavigate()
  const { data, isLoading } = usePayslips()
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const payslips = data ?? []
  const employeeName = useMemo(
    () => new Map((employeesData ?? []).map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employeesData],
  )

  const columns = useMemo<DataGridColumn<PayslipOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', filter: 'text', filterValue: (p) => employeeName.get(p.employee_id) ?? p.employee_id, cell: (p) => <span className="font-semibold text-ink">{employeeName.get(p.employee_id) ?? p.employee_id}</span> },
      { id: 'period', header: 'Period', cell: (p) => `${p.period_start} → ${p.period_end}` },
      { id: 'net', header: 'Net', align: 'right', mono: true, cell: (p) => p.net },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (p) => p.status, cell: (p) => <Badge>{p.status}</Badge> },
    ],
    [employeeName],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'Payslips']} title="Payslips" count={payslips.length}>
      <DataGrid
        columns={columns}
        rows={payslips}
        rowKey={(p) => p.id}
        loading={isLoading}
        onRowClick={(p) => navigate(`/payroll/payslips/${p.id}`)}
        searchPlaceholder="Filter by employee"
        pageSize={20}
        emptyLabel="No payslips yet"
      />
    </PageLayout>
  )
}

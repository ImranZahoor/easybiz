import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, DataGrid, PageLayout, type DataGridColumn } from '@easybiz/ui'
import { type PayslipOut } from '@easybiz/api-client'
import { useMyPayslips } from './payrollAdmin'
import { downloadFile } from '../../app/downloadFile'

export function MyPayslips() {
  const navigate = useNavigate()
  const { data, isLoading } = useMyPayslips()
  const payslips = data ?? []

  const columns = useMemo<DataGridColumn<PayslipOut>[]>(
    () => [
      { id: 'number', header: 'Payslip', mono: true, cell: (p) => p.number || '—' },
      { id: 'period', header: 'Period', cell: (p) => `${p.period_start} → ${p.period_end}` },
      { id: 'net', header: 'Net', align: 'right', mono: true, cell: (p) => p.net },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (p) => p.status, cell: (p) => <Badge>{p.status}</Badge> },
      {
        id: 'pdf',
        header: '',
        align: 'right',
        cell: (p) => (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Download payslip ${p.number || ''} PDF`}
            onClick={(event) => {
              event.stopPropagation()
              void downloadFile(`/api/payroll/payslips/${p.id}/pdf`, `payslip-${p.number || p.id}.pdf`)
            }}
          >
            PDF
          </Button>
        ),
      },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['Payroll', 'My payslips']} title="My payslips" count={payslips.length}>
      <DataGrid
        columns={columns}
        rows={payslips}
        rowKey={(p) => p.id}
        loading={isLoading}
        onRowClick={(p) => navigate(`/payroll/payslips/${p.id}`)}
        pageSize={20}
        emptyLabel="No payslips yet"
      />
    </PageLayout>
  )
}

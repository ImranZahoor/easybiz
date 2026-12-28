import { useParams } from 'react-router-dom'
import { Badge, Button, Card, DetailList, PageLayout, SectionHeading, Spinner } from '@easybiz/ui'
import { usePayslip } from './payrollAdmin'
import { downloadFile } from '../../app/downloadFile'

const DEDUCTION_KINDS = new Set(['deduction'])

export function Payslip() {
  const { id = '' } = useParams()
  const { data: payslip, isLoading } = usePayslip(id)

  if (isLoading || !payslip) {
    return (
      <PageLayout breadcrumb={['Payroll', 'Payslips', 'Detail']} title="Payslip">
        <Spinner />
      </PageLayout>
    )
  }

  const lines = payslip.lines.filter((l) => l.shown_on_payslip)
  const earnings = lines.filter((l) => !DEDUCTION_KINDS.has(l.kind))
  const deductions = lines.filter((l) => DEDUCTION_KINDS.has(l.kind))

  return (
    <PageLayout
      breadcrumb={['Payroll', 'Payslips', payslip.number || 'Payslip']}
      title={`Payslip ${payslip.number || ''}`.trim()}
      actions={
        <Button
          variant="secondary"
          onClick={() => void downloadFile(`/api/payroll/payslips/${id}/pdf`, `payslip-${payslip.number || id}.pdf`)}
        >
          Download PDF
        </Button>
      }
    >
      <div className="flex max-w-2xl flex-col gap-6">
        <Card>
          <div className="flex items-center justify-between">
            <SectionHeading>
              {payslip.period_start} → {payslip.period_end}
            </SectionHeading>
            <Badge>{payslip.status}</Badge>
          </div>
          <DetailList
            figure={{ value: payslip.net, label: `Net pay (${payslip.currency}) · ${payslip.payment_method}` }}
            items={[
              { key: 'gross', label: 'Gross', value: payslip.gross },
              { key: 'deductions', label: 'Total deductions', value: payslip.total_deductions },
            ]}
          />
        </Card>

        <Card>
          <SectionHeading>Earnings</SectionHeading>
          <DetailList items={earnings.map((l) => ({ key: l.component_code, label: l.component_code, value: l.amount }))} />
        </Card>

        {deductions.length > 0 && (
          <Card>
            <SectionHeading>Deductions</SectionHeading>
            <DetailList items={deductions.map((l) => {
              const deferred = (l.resolved_config as Record<string, string> | undefined)?.deferred
              return { key: l.component_code, label: deferred ? `${l.component_code} (${deferred} deferred)` : l.component_code, value: l.amount }
            })} />
          </Card>
        )}
      </div>
    </PageLayout>
  )
}

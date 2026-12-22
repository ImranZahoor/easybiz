import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Badge,
  Button,
  DataGrid,
  PageLayout,
  Select,
  Spinner,
  Stepper,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { getAccessToken, type PayslipOut } from '@easybiz/api-client'
import { useEasybizModulesHrApiListEmployees } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { canCompute, canExport, canMarkPaid, canSubmit, formatPeriod, runSteps } from './payRunForm'
import { useComputeRun, useMarkPaid, useRun, useRunPayslips, useSetPaymentMethod, useSubmitRun } from './payrollAdmin'

const PAYMENT_METHODS = ['bank_transfer', 'cash', 'cheque']

async function downloadCsv(path: string, filename: string) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` } })
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function PayRunDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canPay = hasPermission('payroll.run.pay')
  const canManage = hasPermission('payroll.run.manage')

  const { data: run, isLoading, refetch } = useRun(id)
  const { data: payslipsData, refetch: refetchPayslips } = useRunPayslips(id)
  const { data: employeesData } = useEasybizModulesHrApiListEmployees()
  const computeRun = useComputeRun()
  const submitRun = useSubmitRun()
  const markPaid = useMarkPaid()
  const setPaymentMethod = useSetPaymentMethod()
  const isDraft = run?.status === 'draft'

  const payslips = payslipsData ?? []
  const employeeName = useMemo(
    () => new Map((employeesData ?? []).map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`])),
    [employeesData],
  )

  async function runAction(action: () => Promise<unknown>, success: string, failure: string) {
    try {
      await action()
    } catch (error) {
      handleMutationError(error, failure)
      return
    }
    await Promise.all([refetch(), refetchPayslips()])
    toast.success(success)
  }

  async function changeMethod(payslipId: string, method: string) {
    try {
      await setPaymentMethod.mutateAsync({ payslipId, data: { payment_method: method } })
    } catch (error) {
      handleMutationError(error, "Couldn't change payment method")
      return
    }
    await refetchPayslips()
  }

  const columns = useMemo<DataGridColumn<PayslipOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', cell: (p) => <span className="font-semibold text-ink">{employeeName.get(p.employee_id) ?? p.employee_id}</span> },
      {
        id: 'method', header: 'Method',
        cell: (p) => (isDraft
          ? <Select options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))} value={p.payment_method} onValueChange={(v) => void changeMethod(p.id, v)} aria-label="Payment method" />
          : p.payment_method),
      },
      { id: 'gross', header: 'Gross', align: 'right', mono: true, cell: (p) => p.gross },
      { id: 'deductions', header: 'Deductions', align: 'right', mono: true, cell: (p) => p.total_deductions },
      { id: 'net', header: 'Net', align: 'right', mono: true, cell: (p) => p.net },
      { id: 'status', header: 'Status', cell: (p) => <Badge>{p.status}</Badge> },
    ],
    [employeeName, isDraft],
  )

  if (isLoading || !run) {
    return (
      <PageLayout breadcrumb={['Payroll', 'Pay runs', 'Detail']} title="Pay run">
        <Spinner />
      </PageLayout>
    )
  }

  return (
    <PageLayout
      breadcrumb={['Payroll', 'Pay runs', run.number || 'Draft']}
      title={`${run.pay_group_code} · ${formatPeriod(run.period_start, run.period_end)}`}
    >
      <div className="flex flex-col gap-6">
        <Stepper steps={runSteps(run.status)} activeKey={run.status === 'rejected' ? 'draft' : run.status} />

        <div className="flex flex-wrap gap-2">
          {canManage && canCompute(run.status) && (
            <Button loading={computeRun.isPending} onClick={() => void runAction(() => computeRun.mutateAsync({ runId: run.id }), 'Run computed', "Couldn't compute run")}>
              Compute
            </Button>
          )}
          {canManage && canSubmit(run.status) && (
            <Button variant="secondary" loading={submitRun.isPending} onClick={() => void runAction(() => submitRun.mutateAsync({ runId: run.id }), 'Submitted for approval', "Couldn't submit run")}>
              Submit for approval
            </Button>
          )}
          {canPay && canMarkPaid(run.status) && (
            <Button loading={markPaid.isPending} onClick={() => void runAction(() => markPaid.mutateAsync({ runId: run.id }), 'Run marked paid', "Couldn't mark paid")}>
              Mark paid
            </Button>
          )}
          {canPay && canExport(run.status) && (
            <>
              <Button variant="ghost" onClick={() => void downloadCsv(`/api/payroll/runs/${run.id}/bank-file`, `bank-file-${run.number}.csv`)}>Bank file</Button>
              <Button variant="ghost" onClick={() => void downloadCsv(`/api/payroll/runs/${run.id}/cash-sheet`, `cash-sheet-${run.number}.csv`)}>Cash sheet</Button>
              <Button variant="ghost" onClick={() => void downloadCsv(`/api/payroll/runs/${run.id}/journal`, `journal-${run.number}.csv`)}>Journal</Button>
            </>
          )}
        </div>

        <DataGrid
          columns={columns}
          rows={payslips}
          rowKey={(p) => p.id}
          onRowClick={(p) => navigate(`/payroll/payslips/${p.id}`)}
          searchPlaceholder="Filter by employee"
          pageSize={20}
          emptyLabel="No payslips — compute the run"
        />
      </div>
    </PageLayout>
  )
}

import { useEffect, useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type PeriodOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { useCompanies, useCreatePeriod, usePeriods, useSetPeriodStatus } from './accountingAdmin'

const STATUSES = ['open', 'soft_closed', 'hard_closed']

type Panel = { mode: 'add' } | { mode: 'status'; period: PeriodOut } | null

/** Fiscal periods: posting is allowed only while a period is open (soft-closed = adjustments only). */
export function Periods() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canClose = hasPermission('accounting.period.close')

  const { data: companiesData } = useCompanies()
  const companies = useMemo(() => companiesData ?? [], [companiesData])
  const [companyId, setCompanyId] = useState('')
  useEffect(() => {
    if (!companyId && companies.length) setCompanyId(companies[0]!.id)
  }, [companies, companyId])

  const { data, isLoading, refetch } = usePeriods(companyId, { query: { enabled: !!companyId } })
  const periods = useMemo(() => data ?? [], [data])
  const create = useCreatePeriod()
  const setStatus = useSetPeriodStatus()

  const [panel, setPanel] = useState<Panel>(null)
  const [fiscalYear, setFiscalYear] = useState('')
  const [start, setStart] = useState<Date | null>(null)
  const [end, setEnd] = useState<Date | null>(null)
  const [status, setStatusValue] = useState('open')

  function openAdd() {
    setFiscalYear(''); setStart(null); setEnd(null); setPanel({ mode: 'add' })
  }
  function openStatus(period: PeriodOut) {
    setStatusValue(period.status); setPanel({ mode: 'status', period })
  }

  const canSubmitAdd = fiscalYear.trim() !== '' && start !== null && end !== null

  async function submit() {
    if (!panel) return
    try {
      if (panel.mode === 'add') {
        if (!canSubmitAdd) return
        await create.mutateAsync({ companyId, data: { fiscal_year: Number(fiscalYear), start: dateToIso(start)!, end: dateToIso(end)! } })
      } else {
        await setStatus.mutateAsync({ periodId: panel.period.id, data: { status } })
      }
    } catch (error) {
      handleMutationError(error, panel.mode === 'add' ? "Couldn't create period" : "Couldn't change status")
      return
    }
    await refetch()
    toast.success(panel.mode === 'add' ? 'Period created' : 'Period updated')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<PeriodOut>[]>(() => [
    { id: 'year', header: 'Fiscal year', cell: (p) => p.fiscal_year },
    { id: 'start', header: 'Start', cell: (p) => p.start },
    { id: 'end', header: 'End', cell: (p) => p.end },
    { id: 'status', header: 'Status', filter: 'select', filterValue: (p) => p.status, cell: (p) => <span className="capitalize">{p.status.replace('_', ' ')}</span> },
  ], [])

  const companyOptions = companies.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))

  return (
    <PageLayout breadcrumb={['Accounting', 'Periods']} title="Periods" count={periods.length}>
      <div className="mb-4">
        <Field label="Company">
          <Select aria-label="Company"
            options={companyOptions.length ? companyOptions : [{ value: '', label: 'No companies yet' }]}
            value={companyId} onValueChange={setCompanyId} />
        </Field>
      </div>

      <DataGrid columns={columns} rows={periods} rowKey={(p) => p.id} loading={isLoading}
        onRowClick={canClose ? openStatus : undefined}
        actions={canClose && companyId ? <Button onClick={openAdd}>New period</Button> : undefined}
        pageSize={12} emptyLabel={companyId ? 'No periods yet' : 'Select a company'} />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={panel?.mode === 'add' ? 'New period' : `Period ${panel?.period.fiscal_year}`}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || setStatus.isPending} primaryDisabled={panel?.mode === 'add' && !canSubmitAdd} />}>
        {panel?.mode === 'add' ? (
          <div className="flex flex-col gap-4">
            <Field label="Fiscal year"><Input value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} /></Field>
            <Field label="Start"><DateField value={start} onChange={setStart} aria-label="Start" /></Field>
            <Field label="End"><DateField value={end} onChange={setEnd} aria-label="End" /></Field>
          </div>
        ) : (
          <Field label="Status" help="soft-closed allows adjustments only; hard-closed blocks posting">
            <Select aria-label="Status" options={STATUSES.map((s) => ({ value: s, label: s.replace('_', ' ') }))} value={status} onValueChange={setStatusValue} />
          </Field>
        )}
      </SidePanel>
    </PageLayout>
  )
}

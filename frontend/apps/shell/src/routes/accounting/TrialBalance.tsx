import { useEffect, useMemo, useState } from 'react'
import {
  Button, DataGrid, Field, PageLayout, Select, type DataGridColumn,
} from '@easybiz/ui'
import { type DatasetRunOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { downloadFile } from '../../app/downloadFile'
import { useRunDataset } from '../reporting/datasetAdmin'
import { useCompanies } from './accountingAdmin'

const DATASET = 'accounting.trial_balance'
type Row = Record<string, unknown>

/** Trial balance: the Balance rollup per account, with CSV/XLSX export. */
export function TrialBalance() {
  const handleMutationError = useMutationErrorHandler()
  const { data: companiesData } = useCompanies()
  const companies = useMemo(() => companiesData ?? [], [companiesData])
  const [company, setCompany] = useState('')
  const run = useRunDataset()
  const [result, setResult] = useState<DatasetRunOut | null>(null)

  const body = useMemo(() => (company ? { filters: { company } } : {}), [company])

  async function doRun() {
    try {
      setResult(await run.mutateAsync({ key: DATASET, data: body }))
    } catch (error) {
      handleMutationError(error, "Couldn't run the trial balance")
    }
  }

  // Run once on mount so the screen is not empty; re-run is manual via the toolbar.
  useEffect(() => { void doRun() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo<DataGridColumn<Row>[]>(
    () => (result?.columns ?? []).map((c) => ({
      id: c.name, header: c.label, cell: (row: Row) => String(row[c.name] ?? ''),
    })),
    [result],
  )
  const rows = (result?.rows ?? []) as Row[]
  const companyOptions = [{ value: '', label: 'All companies' }, ...companies.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))]

  return (
    <PageLayout breadcrumb={['Accounting', 'Trial balance']} title="Trial balance" count={rows.length}>
      <div className="mb-4 flex items-end gap-3">
        <Field label="Company">
          <Select aria-label="Company" options={companyOptions} value={company} onValueChange={(v) => { setCompany(v) }} />
        </Field>
        <Button onClick={() => void doRun()} loading={run.isPending}>Run</Button>
        <Button variant="secondary" onClick={() => void downloadFile(`/api/core/reporting/datasets/${DATASET}/export`, `${DATASET}.csv`, { method: 'POST', body })}>Download CSV</Button>
        <Button variant="secondary" onClick={() => void downloadFile(`/api/core/reporting/datasets/${DATASET}/export?fmt=xlsx`, `${DATASET}.xlsx`, { method: 'POST', body })}>Download XLSX</Button>
      </div>

      <DataGrid columns={columns} rows={rows} rowKey={(r) => String(r.account_code ?? '')} loading={run.isPending}
        pageSize={20} emptyLabel="No balances yet" />
    </PageLayout>
  )
}

import { useMemo, useState } from 'react'
import { Button, Card, DateField, Field, Input, PageLayout, Select, SectionHeading, Spinner } from '@easybiz/ui'
import { type DatasetOut, type DatasetRunOut, type ReportOut, type ReportRunOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { downloadFile } from '../../app/downloadFile'
import { dateToIso } from '../hrms/employeeForm'
import { useDatasets, useReports, useRunDataset, useRunReport } from './datasetAdmin'

type Cols = { name: string; label: string }[]

function ResultTable({ columns, rows }: { columns: Cols; rows: Record<string, unknown>[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead>
          <tr className="border-b border-line text-left text-muted">
            {columns.map((c) => (
              <th key={c.name} className="px-2 py-1 font-semibold">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-line">
              {columns.map((c) => (
                <td key={c.name} className="px-2 py-1">{String(row[c.name] ?? '')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-2 py-4 text-muted">No rows.</p>}
    </div>
  )
}

export function Reports() {
  const handleMutationError = useMutationErrorHandler()
  const { data: reportsData, isLoading: reportsLoading } = useReports()
  const { data: datasetsData, isLoading: datasetsLoading } = useDatasets()
  const reports = useMemo(() => reportsData ?? [], [reportsData])
  const datasets = useMemo(() => datasetsData ?? [], [datasetsData])
  const runReport = useRunReport()
  const runDataset = useRunDataset()

  // --- standard reports ---
  const [reportKey, setReportKey] = useState('')
  const [rFrom, setRFrom] = useState<Date | null>(null)
  const [rTo, setRTo] = useState<Date | null>(null)
  const [reportResult, setReportResult] = useState<ReportRunOut | null>(null)
  const report: ReportOut | undefined = reports.find((r) => r.key === reportKey)

  function reportBody() {
    const body: Record<string, unknown> = {}
    if (report?.params.includes('date_from') && rFrom) body.date_from = dateToIso(rFrom)
    if (report?.params.includes('date_to') && rTo) body.date_to = dateToIso(rTo)
    return body
  }

  async function doRunReport() {
    if (!reportKey) return
    try {
      setReportResult(await runReport.mutateAsync({ key: reportKey, data: reportBody() }))
    } catch (e) {
      handleMutationError(e, "Couldn't run report")
    }
  }

  // --- datasets ---
  const [key, setKey] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState<Date | null>(null)
  const [to, setTo] = useState<Date | null>(null)
  const [result, setResult] = useState<DatasetRunOut | null>(null)
  const selected: DatasetOut | undefined = datasets.find((d) => d.key === key)

  function datasetBody() {
    const body: Record<string, unknown> = {}
    if (status.trim() && selected?.filterable.includes('status')) body.filters = { status: status.trim() }
    if (selected?.date_column) {
      if (from) body.date_from = dateToIso(from)
      if (to) body.date_to = dateToIso(to)
    }
    return body
  }

  async function doRunDataset() {
    if (!key) return
    try {
      setResult(await runDataset.mutateAsync({ key, data: datasetBody() }))
    } catch (e) {
      handleMutationError(e, "Couldn't run report")
    }
  }

  return (
    <PageLayout breadcrumb={['Company', 'Reports']} title="Reports">
      {reportsLoading || datasetsLoading ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-6">
          <Card title="Standard reports">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Report">
                <Select
                  aria-label="Report"
                  options={[{ value: '', label: 'Select a report' }, ...reports.map((r) => ({ value: r.key, label: r.label }))]}
                  value={reportKey}
                  onValueChange={(v) => { setReportKey(v); setReportResult(null) }}
                />
              </Field>
              {report?.params.includes('date_from') && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="From"><DateField value={rFrom} onChange={setRFrom} aria-label="Report from" /></Field>
                  <Field label="To"><DateField value={rTo} onChange={setRTo} aria-label="Report to" /></Field>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => void doRunReport()} disabled={!reportKey} loading={runReport.isPending}>Run</Button>
              {report && (
                <>
                  <Button variant="secondary" onClick={() => void downloadFile(`/api/core/reporting/reports/${reportKey}/pdf`, `${reportKey}.pdf`, { method: 'POST', body: reportBody() })}>Generate PDF</Button>
                  <Button variant="secondary" onClick={() => void downloadFile(`/api/core/reporting/reports/${reportKey}/csv`, `${reportKey}.csv`, { method: 'POST', body: reportBody() })}>Download CSV</Button>
                </>
              )}
            </div>
            {reportResult && (
              <ResultTable columns={reportResult.columns} rows={reportResult.rows as Record<string, unknown>[]} />
            )}
          </Card>

          <Card title="Datasets">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dataset">
                <Select
                  aria-label="Dataset"
                  options={[{ value: '', label: 'Select a dataset' }, ...datasets.map((d) => ({ value: d.key, label: d.label }))]}
                  value={key}
                  onValueChange={(v) => { setKey(v); setResult(null) }}
                />
              </Field>
              {selected?.filterable.includes('status') && (
                <Field label="Status (optional)"><Input value={status} onChange={(e) => setStatus(e.target.value)} /></Field>
              )}
              {selected?.date_column && (
                <>
                  <Field label="From"><DateField value={from} onChange={setFrom} aria-label="From" /></Field>
                  <Field label="To"><DateField value={to} onChange={setTo} aria-label="To" /></Field>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => void doRunDataset()} disabled={!key} loading={runDataset.isPending}>Run</Button>
              {selected && (
                <Button variant="secondary" onClick={() => void downloadFile(`/api/core/reporting/datasets/${key}/export`, `${key}.csv`, { method: 'POST', body: datasetBody() })}>Download CSV</Button>
              )}
            </div>
            {result && (
              <>
                <SectionHeading>{result.rows.length} row{result.rows.length === 1 ? '' : 's'}</SectionHeading>
                <ResultTable columns={result.columns} rows={result.rows as Record<string, unknown>[]} />
              </>
            )}
          </Card>
        </div>
      )}
    </PageLayout>
  )
}

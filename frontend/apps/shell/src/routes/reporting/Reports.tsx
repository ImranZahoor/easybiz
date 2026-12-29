import { useMemo, useState } from 'react'
import { Button, Card, DateField, Field, Input, PageLayout, Select, Spinner } from '@easybiz/ui'
import { type DatasetOut, type DatasetRunOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { downloadFile } from '../../app/downloadFile'
import { dateToIso } from '../hrms/employeeForm'
import { useDatasets, useRunDataset } from './datasetAdmin'

/** Company → Reports: run a registered dataset (optional status filter + date range) and preview or
 * download the rows. The full column-pick / join / group-by builder is a later slice. */
export function Reports() {
  const handleMutationError = useMutationErrorHandler()
  const { data: datasetsData, isLoading } = useDatasets()
  const datasets = useMemo(() => datasetsData ?? [], [datasetsData])
  const run = useRunDataset()

  const [key, setKey] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState<Date | null>(null)
  const [to, setTo] = useState<Date | null>(null)
  const [result, setResult] = useState<DatasetRunOut | null>(null)

  const selected: DatasetOut | undefined = datasets.find((d) => d.key === key)

  function buildBody() {
    const body: Record<string, unknown> = {}
    if (status.trim() && selected?.filterable.includes('status')) body.filters = { status: status.trim() }
    if (selected?.date_column) {
      if (from) body.date_from = dateToIso(from)
      if (to) body.date_to = dateToIso(to)
    }
    return body
  }

  async function doRun() {
    if (!key) return
    try {
      const res = await run.mutateAsync({ key, data: buildBody() })
      setResult(res)
    } catch (error) {
      handleMutationError(error, "Couldn't run report")
    }
  }

  return (
    <PageLayout breadcrumb={['Company', 'Reports']} title="Reports">
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Report">
                <Select
                  aria-label="Report"
                  options={[{ value: '', label: 'Select a report' }, ...datasets.map((d) => ({ value: d.key, label: d.label }))]}
                  value={key}
                  onValueChange={(v) => {
                    setKey(v)
                    setResult(null)
                  }}
                />
              </Field>
              {selected?.filterable.includes('status') && (
                <Field label="Status (optional)">
                  <Input value={status} onChange={(e) => setStatus(e.target.value)} />
                </Field>
              )}
              {selected?.date_column && (
                <>
                  <Field label="From">
                    <DateField value={from} onChange={setFrom} aria-label="From" />
                  </Field>
                  <Field label="To">
                    <DateField value={to} onChange={setTo} aria-label="To" />
                  </Field>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => void doRun()} disabled={!key} loading={run.isPending}>
                Run
              </Button>
              {selected && (
                <Button
                  variant="secondary"
                  disabled={!key}
                  onClick={() =>
                    void downloadFile(`/api/core/reporting/datasets/${key}/export`, `${key}.csv`, {
                      method: 'POST',
                      body: buildBody(),
                    })
                  }
                >
                  Download CSV
                </Button>
              )}
            </div>
          </Card>

          {result && (
            <Card title={`${selected?.label ?? ''} · ${result.rows.length} row${result.rows.length === 1 ? '' : 's'}`}>
              <div className="overflow-x-auto">
                <table className="w-full text-small">
                  <thead>
                    <tr className="border-b border-line text-left text-muted">
                      {result.columns.map((c) => (
                        <th key={c.name} className="px-2 py-1 font-semibold">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, i) => (
                      <tr key={i} className="border-b border-line">
                        {result.columns.map((c) => (
                          <td key={c.name} className="px-2 py-1">
                            {String((row as Record<string, unknown>)[c.name] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {result.rows.length === 0 && <p className="px-2 py-4 text-muted">No rows.</p>}
              </div>
            </Card>
          )}
        </div>
      )}
    </PageLayout>
  )
}

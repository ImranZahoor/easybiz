import { useMemo, useState } from 'react'
import { Button, Card, Checkbox, Field, Input, Select, useToast } from '@easybiz/ui'
import { type BuilderRunOut, type DatasetOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { downloadFile } from '../../app/downloadFile'
import {
  useBuilderRun,
  useCreateSavedReport,
  useDatasets,
  useDeleteSavedReport,
  useRunSavedReport,
  useSavedReports,
} from './datasetAdmin'
import { ResultTable } from './ResultTable'

export function ReportBuilder() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { data: datasetsData } = useDatasets()
  const { data: savedData, refetch: refetchSaved } = useSavedReports()
  const datasets = useMemo(() => datasetsData ?? [], [datasetsData])
  const saved = useMemo(() => savedData ?? [], [savedData])
  const builderRun = useBuilderRun()
  const createSaved = useCreateSavedReport()
  const runSaved = useRunSavedReport()
  const deleteSaved = useDeleteSavedReport()

  const [key, setKey] = useState('')
  const [columns, setColumns] = useState<string[]>([])
  const [groupBy, setGroupBy] = useState('')
  const [sums, setSums] = useState<string[]>([])
  const [name, setName] = useState('')
  const [result, setResult] = useState<BuilderRunOut | null>(null)
  const selected: DatasetOut | undefined = datasets.find((d) => d.key === key)
  const numberColumns = selected?.columns.filter((c) => c.type === 'number') ?? []

  function pickDataset(v: string) {
    setKey(v)
    setColumns([])
    setGroupBy('')
    setSums([])
    setResult(null)
  }
  function toggle(list: string[], value: string, set: (v: string[]) => void) {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value])
  }

  function spec() {
    return {
      dataset: key,
      columns,
      group_by: groupBy || null,
      aggregations: groupBy ? sums.map((column) => ({ column, fn: 'sum' })) : [],
    }
  }

  async function run() {
    try {
      setResult(await builderRun.mutateAsync({ data: spec() }))
    } catch (e) {
      handleMutationError(e, "Couldn't run")
    }
  }

  async function save() {
    if (!name.trim()) return
    try {
      await createSaved.mutateAsync({ data: { name: name.trim(), spec: spec() } })
      setName('')
      await refetchSaved()
      toast.success('Report saved')
    } catch (e) {
      handleMutationError(e, "Couldn't save report")
    }
  }

  async function runSavedReport(id: string) {
    try {
      setResult(await runSaved.mutateAsync({ reportId: id }))
    } catch (e) {
      handleMutationError(e, "Couldn't run saved report")
    }
  }

  async function removeSaved(id: string) {
    try {
      await deleteSaved.mutateAsync({ reportId: id })
      await refetchSaved()
    } catch (e) {
      handleMutationError(e, "Couldn't delete")
    }
  }

  const canRun = key !== '' && columns.length > 0

  return (
    <Card title="Build a report">
      <Field label="Dataset">
        <Select
          aria-label="Build dataset"
          options={[{ value: '', label: 'Select a dataset' }, ...datasets.map((d) => ({ value: d.key, label: d.label }))]}
          value={key}
          onValueChange={pickDataset}
        />
      </Field>

      {selected && (
        <>
          <Field label="Columns">
            <div className="flex flex-wrap gap-3">
              {selected.columns.map((c) => (
                <Checkbox key={c.name} label={c.label} checked={columns.includes(c.name)} onCheckedChange={() => toggle(columns, c.name, setColumns)} />
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Group by (optional)">
              <Select
                aria-label="Group by"
                options={[{ value: '', label: 'No grouping' }, ...selected.columns.map((c) => ({ value: c.name, label: c.label }))]}
                value={groupBy}
                onValueChange={(v) => { setGroupBy(v); if (!columns.includes(v) && v) setColumns([...columns, v]) }}
              />
            </Field>
            {groupBy && numberColumns.length > 0 && (
              <Field label="Sum (optional)">
                <div className="flex flex-wrap gap-3">
                  {numberColumns.map((c) => (
                    <Checkbox key={c.name} label={c.label} checked={sums.includes(c.name)} onCheckedChange={() => toggle(sums, c.name, setSums)} />
                  ))}
                </div>
              </Field>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => void run()} disabled={!canRun} loading={builderRun.isPending}>Run</Button>
            <Button variant="secondary" disabled={!canRun} onClick={() => void downloadFile('/api/core/reporting/builder/export', `${key}.csv`, { method: 'POST', body: spec() })}>Download CSV</Button>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Save as…" className="max-w-xs" />
            <Button variant="secondary" disabled={!canRun || !name.trim()} onClick={() => void save()} loading={createSaved.isPending}>Save</Button>
          </div>
        </>
      )}

      {result && <ResultTable columns={result.columns} rows={result.rows as Record<string, unknown>[]} />}

      {saved.length > 0 && (
        <Field label="Saved reports">
          <div className="flex flex-col gap-1">
            {saved.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-md border border-line px-3 py-2">
                <span className="text-body">{r.name}</span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => void runSavedReport(r.id)}>Run</Button>
                  <Button size="sm" variant="ghost" onClick={() => void downloadFile(`/api/core/reporting/saved-reports/${r.id}/export`, `${r.name}.csv`, { method: 'POST', body: {} })}>CSV</Button>
                  <Button size="sm" variant="danger-outline" onClick={() => void removeSaved(r.id)}>Delete</Button>
                </div>
              </div>
            ))}
          </div>
        </Field>
      )}
    </Card>
  )
}

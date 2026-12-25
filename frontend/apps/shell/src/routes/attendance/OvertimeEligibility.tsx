import { useMemo } from 'react'
import { DataGrid, PageLayout, Select, useToast, type DataGridColumn } from '@easybiz/ui'
import {
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizModulesHrApiListEmployees,
} from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useOvertimeEligibility, useSetOvertimeEligibility } from './attendanceAdmin'

const OPTIONS = [
  { value: 'inherit', label: 'Inherit (default)' },
  { value: 'yes', label: 'Eligible' },
  { value: 'no', label: 'Not eligible' },
]

type Row = { key: string; label: string }

function valueFor(map: Map<string, boolean>, key: string): string {
  if (!map.has(key)) return 'inherit'
  return map.get(key) ? 'yes' : 'no'
}

export function OvertimeEligibility() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const overview = useOvertimeEligibility()
  const setPolicy = useSetOvertimeEligibility()
  const { data: orgData } = useEasybizCoreApiCoreRoutesListOrgUnits()
  const { data: empData } = useEasybizModulesHrApiListEmployees()

  const data = overview.data
  const deptMap = useMemo(() => new Map((data?.departments ?? []).map((p) => [p.key, p.eligible])), [data])
  const gradeMap = useMemo(() => new Map((data?.grades ?? []).map((p) => [p.key, p.eligible])), [data])
  const empMap = useMemo(() => new Map((data?.employees ?? []).map((p) => [p.key, p.eligible])), [data])

  const deptRows: Row[] = (orgData ?? []).map((o) => ({ key: o.id, label: o.name }))
  const gradeRows: Row[] = (data?.grades_in_use ?? []).map((g) => ({ key: g, label: g }))
  const empRows: Row[] = (empData ?? []).map((e) => ({ key: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))

  async function apply(level: string, key: string, value: string) {
    const eligible = value === 'inherit' ? null : value === 'yes'
    try {
      await setPolicy.mutateAsync({ data: { level, key, eligible } })
    } catch (error) {
      handleMutationError(error, "Couldn't save the policy")
      return
    }
    await overview.refetch()
    toast.success('Overtime policy saved')
  }

  function table(level: string, rows: Row[], map: Map<string, boolean>, subject: string, empty: string) {
    const columns: DataGridColumn<Row>[] = [
      { id: 'subject', header: subject, sortable: true, sortValue: (r) => r.label, filter: 'text', filterValue: (r) => r.label, cell: (r) => <span className="font-semibold text-ink">{r.label}</span> },
      {
        id: 'eligible', header: 'Overtime', align: 'right',
        cell: (r) => (
          <div className="flex justify-end">
            <Select aria-label={`${r.label} overtime`} options={OPTIONS} value={valueFor(map, r.key)} onValueChange={(v) => void apply(level, r.key, v)} />
          </div>
        ),
      },
    ]
    return (
      <DataGrid columns={columns} rows={rows} rowKey={(r) => r.key} loading={overview.isLoading}
        searchPlaceholder={`Filter ${subject.toLowerCase()}`} pageSize={10} emptyLabel={empty} />
    )
  }

  return (
    <PageLayout breadcrumb={['Attendance', 'Overtime eligibility']} title="Overtime eligibility">
      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-2">
          <h2 className="text-body font-semibold text-ink">By designation / grade</h2>
          <p className="text-small text-ink-soft">The primary rule — e.g. workers eligible, managers not. Overrides the department flag.</p>
          {table('grade', gradeRows, gradeMap, 'Grade', 'No grades on employees yet')}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-body font-semibold text-ink">By department</h2>
          <p className="text-small text-ink-soft">Applies to everyone in the department without a grade or employee rule.</p>
          {table('department', deptRows, deptMap, 'Department', 'No departments')}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-body font-semibold text-ink">Employee overrides</h2>
          <p className="text-small text-ink-soft">Wins over everything above. Leave on “Inherit” unless an individual is an exception.</p>
          {table('employee', empRows, empMap, 'Employee', 'No employees')}
        </section>
      </div>
    </PageLayout>
  )
}

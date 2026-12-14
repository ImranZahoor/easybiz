import { useMemo, useState } from 'react'
import {
  Card,
  DataGrid,
  DateField,
  Field,
  PageLayout,
  SectionHeading,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type DataGridColumn,
} from '@easybiz/ui'
import { usePositions } from './positionAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'
import { useHeadcount, useLeaveUtilization, useOrgUnits, useTenure, useTurnover } from './reportAdmin'
import {
  HEADCOUNT_GROUP_OPTIONS,
  TENURE_BUCKETS,
  averageTenureYears,
  bucketCount,
  entitledDays,
  formatDays,
  headcountKeyLabel,
  orgUnitNames,
  yearOptions,
} from './reportForm'

interface HeadcountRow {
  key: string
  label: string
  count: number
}

interface LeaveRow {
  code: string
  name: string
  entitled: string
  approved: string
  remaining: string
}

function toISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** A labelled statistic — a muted caption over a large figure, in the house Card. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-small text-muted">{label}</p>
      <p className="text-figure font-bold text-ink">{value}</p>
    </Card>
  )
}

/**
 * HR Reports: four tabs — Headcount (grouped by status/org unit/position), Turnover (hires and
 * exits over a date range), Tenure (average and banded), and Leave use (entitled/approved/remaining
 * per leave type for a year). Grouping, date range and year are query controls (they change what the
 * API returns), not column filters. Org-unit, position and leave-type keys resolve to names. All
 * four reads are gated `hr.report.read` by the backend.
 */
export function Reports() {
  const currentYear = new Date().getFullYear()
  const [groupBy, setGroupBy] = useState('status')
  const [start, setStart] = useState<Date | null>(new Date(currentYear, 0, 1))
  const [end, setEnd] = useState<Date | null>(new Date(currentYear, 11, 31))
  const [year, setYear] = useState(String(currentYear))

  const { data: headcountData, isLoading: headcountLoading } = useHeadcount(groupBy)
  const { data: turnover, isLoading: turnoverLoading } = useTurnover(
    start ? toISODate(start) : null,
    end ? toISODate(end) : null,
  )
  const { data: tenure, isLoading: tenureLoading } = useTenure()
  const { data: leaveUtilData, isLoading: leaveLoading } = useLeaveUtilization(Number(year))

  const { data: orgUnitsData } = useOrgUnits()
  const { data: positionsData } = usePositions()
  const { data: leaveTypesData } = useLeaveTypes()

  const names = useMemo(
    () => ({
      orgUnits: orgUnitNames(orgUnitsData ?? []),
      positions: new Map((positionsData ?? []).map((position) => [position.id, position.title])),
    }),
    [orgUnitsData, positionsData],
  )
  const leaveTypeNames = useMemo(
    () => new Map((leaveTypesData ?? []).map((type) => [type.code, type.name])),
    [leaveTypesData],
  )

  const headcountRows = useMemo<HeadcountRow[]>(
    () =>
      (headcountData ?? []).map((row) => ({
        key: row.key ?? '__none__',
        label: headcountKeyLabel(groupBy, row.key, names),
        count: row.count,
      })),
    [headcountData, groupBy, names],
  )

  const leaveRows = useMemo<LeaveRow[]>(
    () =>
      (leaveUtilData ?? []).map((row) => ({
        code: row.leave_type_code,
        name: leaveTypeNames.get(row.leave_type_code) ?? row.leave_type_code,
        entitled: entitledDays(row.total_balance, row.approved_days),
        approved: formatDays(row.approved_days),
        remaining: formatDays(row.total_balance),
      })),
    [leaveUtilData, leaveTypeNames],
  )

  const headcountColumns = useMemo<DataGridColumn<HeadcountRow>[]>(
    () => [
      {
        id: 'group',
        header: HEADCOUNT_GROUP_OPTIONS.find((option) => option.value === groupBy)?.label ?? 'Group',
        filter: 'text',
        filterValue: (row) => row.label,
        cell: (row) => row.label,
      },
      { id: 'count', header: 'Employees', align: 'right', mono: true, cell: (row) => row.count },
    ],
    [groupBy],
  )

  const leaveColumns = useMemo<DataGridColumn<LeaveRow>[]>(
    () => [
      {
        id: 'name',
        header: 'Leave type',
        filter: 'text',
        filterValue: (row) => row.name,
        cell: (row) => <span className="font-semibold text-ink">{row.name}</span>,
      },
      { id: 'entitled', header: 'Entitled', align: 'right', mono: true, cell: (row) => row.entitled },
      { id: 'approved', header: 'Approved', align: 'right', mono: true, cell: (row) => row.approved },
      { id: 'remaining', header: 'Remaining', align: 'right', mono: true, cell: (row) => row.remaining },
    ],
    [],
  )

  const tenureTotal = tenure
    ? TENURE_BUCKETS.reduce((sum, bucket) => sum + bucketCount(tenure.buckets, bucket.key), 0)
    : 0

  return (
    <PageLayout breadcrumb={['Reports']} title="Reports">
      <Tabs defaultValue="headcount">
        <TabsList>
          <TabsTrigger value="headcount">Headcount</TabsTrigger>
          <TabsTrigger value="turnover">Turnover</TabsTrigger>
          <TabsTrigger value="tenure">Tenure</TabsTrigger>
          <TabsTrigger value="leave">Leave use</TabsTrigger>
        </TabsList>

        <TabsContent value="headcount">
          <div className="flex flex-col gap-4">
            <Field label="Group by" className="max-w-48">
              <Select
                aria-label="Group by"
                options={HEADCOUNT_GROUP_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                value={groupBy}
                onValueChange={setGroupBy}
              />
            </Field>
            <DataGrid
              columns={headcountColumns}
              rows={headcountRows}
              rowKey={(row) => row.key}
              loading={headcountLoading}
              pageSize={12}
              emptyLabel="No employees"
            />
          </div>
        </TabsContent>

        <TabsContent value="turnover">
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-3 max-w-md">
              <Field label="From">
                <DateField
                  aria-label="From"
                  value={start}
                  onChange={(value) => value instanceof Date && setStart(value)}
                />
              </Field>
              <Field label="To">
                <DateField aria-label="To" value={end} onChange={(value) => value instanceof Date && setEnd(value)} />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <Stat label="Hires" value={turnoverLoading ? '—' : String(turnover?.hires ?? 0)} />
              <Stat label="Exits" value={turnoverLoading ? '—' : String(turnover?.terminations ?? 0)} />
              <Stat label="Net change" value={turnoverLoading ? '—' : String(turnover?.net ?? 0)} />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tenure">
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-4 max-w-md">
              <Stat label="Active employees" value={tenureLoading ? '—' : String(tenure?.employee_count ?? 0)} />
              <Stat
                label="Average tenure (years)"
                value={tenureLoading || !tenure ? '—' : averageTenureYears(tenure.average_days)}
              />
            </div>
            <div className="flex flex-col gap-3">
              <SectionHeading>By tenure band</SectionHeading>
              {TENURE_BUCKETS.map((bucket) => {
                const count = tenure ? bucketCount(tenure.buckets, bucket.key) : 0
                const pct = tenureTotal > 0 ? Math.round((count / tenureTotal) * 100) : 0
                return (
                  <div key={bucket.key} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-body text-ink">{bucket.label}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-10 shrink-0 text-right font-mono text-small text-ink">{count}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="leave">
          <div className="flex flex-col gap-4">
            <Field label="Year" className="max-w-32">
              <Select aria-label="Year" options={yearOptions(currentYear)} value={year} onValueChange={setYear} />
            </Field>
            <DataGrid
              columns={leaveColumns}
              rows={leaveRows}
              rowKey={(row) => row.code}
              loading={leaveLoading}
              pageSize={12}
              emptyLabel="No leave recorded for this year"
            />
          </div>
        </TabsContent>
      </Tabs>
    </PageLayout>
  )
}

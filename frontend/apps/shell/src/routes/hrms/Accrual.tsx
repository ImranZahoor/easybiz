import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  DataGrid,
  DateField,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import type { AccrualRunRowOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from './employeeForm'
import { formatHolidayDate } from './calendarForm'
import { leaveTypeName } from './leaveInboxForm'
import { useLeaveTypes } from './leaveTypeAdmin'
import { leaveTypeOptions, runByLabel } from './accrualForm'
import { useAccrualRuns, useRunAccrual, useUsers } from './accrualAdmin'

interface RunAccrualForm {
  leaveTypeId: string
  periodKey: string
  asOf: Date | null
}

const EMPTY_FORM: RunAccrualForm = { leaveTypeId: '', periodKey: '', asOf: null }

/**
 * Accrual run: a read-only history of past runs (Period/Leave type/As of/Balances updated/Run
 * by/Run at) plus a Run accrual SidePanel. The API has no dry-run, so the panel shows a neutral
 * helper note rather than the mockup's "this adds N days to M balances" preview — the real count
 * only comes back once the run has happened, as this screen's `granted` toast.
 */
export function Accrual() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')
  const canReadUsers = hasPermission('core.user.read')

  const { data: runsData, isLoading, refetch } = useAccrualRuns()
  const { data: leaveTypesData } = useLeaveTypes()
  const { data: usersData } = useUsers(canReadUsers)
  const runAccrual = useRunAccrual()

  const runs = runsData ?? []
  const leaveTypes = leaveTypesData ?? []
  const users = usersData ?? []

  const [panelOpen, setPanelOpen] = useState(false)
  const [form, setForm] = useState<RunAccrualForm>(EMPTY_FORM)

  function openPanel() {
    setForm({ ...EMPTY_FORM, asOf: new Date() })
    setPanelOpen(true)
  }

  function closePanel() {
    setPanelOpen(false)
  }

  function setField<K extends keyof RunAccrualForm>(key: K, value: RunAccrualForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const canSubmit = form.leaveTypeId !== '' && form.periodKey.trim().length > 0 && form.asOf !== null

  async function handleSubmit() {
    if (!canSubmit || !form.asOf) return
    try {
      const result = await runAccrual.mutateAsync({
        data: { leave_type_id: form.leaveTypeId, period_key: form.periodKey.trim(), as_of: dateToIso(form.asOf)! },
      })
      await refetch()
      toast.success(`${result.granted} ${result.granted === 1 ? 'balance' : 'balances'} updated`)
      closePanel()
    } catch (error) {
      handleMutationError(error, "Couldn't run accrual")
    }
  }

  const columns = useMemo<DataGridColumn<AccrualRunRowOut>[]>(
    () => [
      {
        id: 'period_key',
        header: 'Period',
        mono: true,
        filter: 'text',
        filterValue: (run) => run.period_key,
        cell: (run) => run.period_key,
      },
      {
        id: 'leave_type',
        header: 'Leave type',
        filter: 'select',
        filterValue: (run) => leaveTypeName(leaveTypes, run.leave_type_code),
        cell: (run) => leaveTypeName(leaveTypes, run.leave_type_code),
      },
      {
        id: 'as_of',
        header: 'As of',
        cell: (run) => formatHolidayDate(run.as_of),
      },
      {
        id: 'granted',
        header: 'Balances updated',
        align: 'right',
        cell: (run) => run.granted,
      },
      {
        id: 'run_by',
        header: 'Run by',
        filter: 'text',
        filterValue: (run) => runByLabel(users, run.actor_id),
        cell: (run) => runByLabel(users, run.actor_id),
      },
      {
        id: 'created_at',
        header: 'Run at',
        cell: (run) => formatHolidayDate(run.created_at),
      },
    ],
    [leaveTypes, users],
  )

  return (
    <PageLayout
      breadcrumb={['HR settings', 'Accrual run']}
      title="Accrual run"
      count={runs.length}
      subtitle={<p className="text-small text-muted">Adds each person's entitlement for the period to their balance. Run it once per leave type and period.</p>}
    >
      <DataGrid
        columns={columns}
        rows={runs}
        rowKey={(run) => run.id}
        loading={isLoading}
        searchPlaceholder="Filter by period or who ran it"
        actions={canManage ? <Button onClick={openPanel}>Run accrual</Button> : undefined}
        pageSize={12}
        emptyLabel="No accrual runs yet"
      />

      <SidePanel
        open={panelOpen}
        onOpenChange={(open) => !open && closePanel()}
        eyebrow="Accrual run"
        title="Run accrual"
        onConfirm={() => void handleSubmit()}
        footer={
          <DialogFooter
            primaryLabel="Run accrual"
            onCancel={closePanel}
            onPrimary={() => void handleSubmit()}
            primaryLoading={runAccrual.isPending}
            primaryDisabled={!canSubmit}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Leave type">
            <Select
              aria-label="Leave type"
              options={leaveTypeOptions(leaveTypes)}
              value={form.leaveTypeId}
              onValueChange={(value) => setField('leaveTypeId', value)}
              placeholder="Select a leave type"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Period" help="The accrual period's identifier, e.g. a year ('2026') for annual accrual or a month ('2026-03') for monthly.">
              <Input
                placeholder="2026"
                value={form.periodKey}
                onChange={(event) => setField('periodKey', event.target.value)}
              />
            </Field>
            <Field label="As of">
              <DateField value={form.asOf} onChange={(value) => setField('asOf', value)} aria-label="As of" />
            </Field>
          </div>
          <Alert variant="info">This credits every active employee for the selected leave type.</Alert>
        </div>
      </SidePanel>
    </PageLayout>
  )
}

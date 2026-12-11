import { useMemo, useState } from 'react'
import {
  Button,
  Card,
  Checkbox,
  DataGrid,
  DateField,
  DetailList,
  DialogFooter,
  EmptyState,
  Field,
  Select,
  SidePanel,
  Spinner,
  StatusChip,
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type LeaveRequestOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import { formatLeaveDateRange, formatWorkingDays, halfDayNote, leaveTypeName } from '../hrms/leaveInboxForm'
import { canCancelRequest, leaveTypeNameById } from './myLeaveForm'
import { useCancelLeave, useCreateLeave, useLeaveTypes, useMe, useMyBalances, useMyLeaveRequests } from './myLeaveAdmin'

/**
 * My leave (ESS): the caller's own balances and requests, plus a Request leave SidePanel.
 * `CreateLeave` never sends `employee_id` — an omitted one defaults to the caller's own employee
 * server-side (sending one is only honored for `hr.employee.manage` callers). `working_days` is
 * computed server-side, not previewed here.
 *
 * Rendered inside `MyHrLayout`'s Tabs — no PageLayout/PageHeader of its own.
 */
export function MyLeave() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const { data: employee, isLoading: employeeLoading, error: employeeError } = useMe()
  const { data: balancesData, isLoading: balancesLoading, refetch: refetchBalances } = useMyBalances()
  const { data: requestsData, isLoading: requestsLoading, refetch: refetchRequests } = useMyLeaveRequests()
  const { data: leaveTypesData } = useLeaveTypes()

  const createLeave = useCreateLeave()
  const cancelLeave = useCancelLeave()

  const balances = balancesData ?? []
  const requests = requestsData ?? []
  const leaveTypes = leaveTypesData ?? []

  const [requestOpen, setRequestOpen] = useState(false)
  const [leaveTypeCode, setLeaveTypeCode] = useState('')
  const [startDate, setStartDate] = useState<Date | null>(null)
  const [endDate, setEndDate] = useState<Date | null>(null)
  const [startHalf, setStartHalf] = useState(false)
  const [endHalf, setEndHalf] = useState(false)
  const [reason, setReason] = useState('')
  const [cancelingId, setCancelingId] = useState<string | null>(null)

  function openRequestPanel() {
    setLeaveTypeCode('')
    setStartDate(null)
    setEndDate(null)
    setStartHalf(false)
    setEndHalf(false)
    setReason('')
    setRequestOpen(true)
  }

  const canSubmitRequest = leaveTypeCode.trim().length > 0 && startDate !== null && endDate !== null

  async function handleCreateLeave() {
    if (!canSubmitRequest || !startDate || !endDate) return
    try {
      await createLeave.mutateAsync({
        data: {
          leave_type_code: leaveTypeCode,
          start_date: dateToIso(startDate)!,
          end_date: dateToIso(endDate)!,
          start_half: startHalf,
          end_half: endHalf,
          reason: reason.trim() || undefined,
        },
      })
    } catch (error) {
      handleMutationError(error, "Couldn't request leave")
      return
    }
    await Promise.all([refetchBalances(), refetchRequests()])
    toast.success('Leave requested')
    setRequestOpen(false)
  }

  async function handleCancel(requestId: string) {
    try {
      await cancelLeave.mutateAsync({ requestId })
    } catch (error) {
      handleMutationError(error, "Couldn't cancel request")
      setCancelingId(null)
      return
    }
    await Promise.all([refetchBalances(), refetchRequests()])
    toast.success('Request cancelled')
    setCancelingId(null)
  }

  const columns = useMemo<DataGridColumn<LeaveRequestOut>[]>(
    () => [
      {
        id: 'type',
        header: 'Type',
        filter: 'select',
        filterValue: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
        cell: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
      },
      {
        id: 'dates',
        header: 'Dates',
        cell: (request) => {
          const note = halfDayNote(request)
          return (
            <div className="flex flex-col">
              <span>{formatLeaveDateRange(request)}</span>
              {note && <span className="text-small text-muted">{note}</span>}
            </div>
          )
        },
      },
      {
        id: 'days',
        header: 'Days',
        mono: true,
        align: 'right',
        cell: (request) => formatWorkingDays(request.working_days),
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (request) => request.status,
        cell: (request) => <StatusChip status={request.status} />,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (request) => {
          if (!canCancelRequest(request)) return null
          if (cancelingId === request.id) {
            return (
              <div className="flex items-center justify-end gap-2">
                <span className="text-small text-muted">Cancel this request?</span>
                <Button size="sm" variant="secondary" onClick={() => setCancelingId(null)}>
                  Keep it
                </Button>
                <Button size="sm" variant="danger" loading={cancelLeave.isPending} onClick={() => void handleCancel(request.id)}>
                  Confirm cancel
                </Button>
              </div>
            )
          }
          return (
            <Button size="sm" variant="danger-outline" onClick={() => setCancelingId(request.id)}>
              Cancel…
            </Button>
          )
        },
      },
    ],
    [leaveTypes, cancelingId, cancelLeave.isPending],
  )

  if (employeeLoading) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size="lg" label="Loading your leave" />
      </div>
    )
  }

  if (employeeError instanceof ApiError && employeeError.status === 404) {
    return (
      <EmptyState
        title="You don't have an employee record"
        description="Ask your HR admin to link your account to an employee record."
      />
    )
  }

  if (!employee) return null

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {balances.map((balance) => (
          <Card key={balance.id}>
            <DetailList
              figure={{ value: `${formatWorkingDays(balance.balance)} days`, label: 'Left' }}
              items={[{ key: 'type', label: 'Type', value: leaveTypeNameById(leaveTypes, balance.leave_type_id) }]}
            />
          </Card>
        ))}
        {balances.length === 0 && !balancesLoading && (
          <EmptyState
            title="No balances yet"
            description="Balances show once accrual has run for your leave types."
            className="sm:col-span-2 lg:col-span-4"
          />
        )}
      </div>

      <DataGrid
        columns={columns}
        rows={requests}
        rowKey={(request) => request.id}
        loading={requestsLoading}
        searchPlaceholder="Filter by type"
        actions={<Button onClick={openRequestPanel}>Request leave</Button>}
        pageSize={12}
        emptyLabel="No requests yet"
      />

      <SidePanel
        open={requestOpen}
        onOpenChange={setRequestOpen}
        title="Request leave"
        onConfirm={() => void handleCreateLeave()}
        footer={
          <DialogFooter
            primaryLabel="Request leave"
            onCancel={() => setRequestOpen(false)}
            onPrimary={() => void handleCreateLeave()}
            primaryLoading={createLeave.isPending}
            primaryDisabled={!canSubmitRequest}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Leave type">
            <Select
              aria-label="Leave type"
              options={leaveTypes.map((type) => ({ value: type.code, label: type.name }))}
              value={leaveTypeCode}
              onValueChange={setLeaveTypeCode}
              placeholder="Select a leave type"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <DateField value={startDate} onChange={setStartDate} aria-label="Start date" />
            </Field>
            <Field label="End date">
              <DateField value={endDate} onChange={setEndDate} aria-label="End date" />
            </Field>
          </div>
          <div className="flex flex-col gap-2">
            <Checkbox
              label="Starts on the second half"
              checked={startHalf}
              onCheckedChange={(checked) => setStartHalf(checked === true)}
            />
            <Checkbox
              label="Ends on the first half"
              checked={endHalf}
              onCheckedChange={(checked) => setEndHalf(checked === true)}
            />
          </div>
          <Field label="Reason" help="Optional">
            <TextArea value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        </div>
      </SidePanel>
    </div>
  )
}

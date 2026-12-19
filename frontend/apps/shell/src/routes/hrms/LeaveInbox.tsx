import { useMemo, useState } from 'react'
import { DataGrid, PageLayout, useToast, type DataGridColumn } from '@easybiz/ui'
import type { LeaveRequestOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useEmployees } from './employeeAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'
import { LeavePanel } from './LeavePanel'
import {
  employeeName,
  formatAskedDate,
  formatLeaveDateRange,
  formatWorkingDays,
  halfDayNote,
  leaveTypeName,
} from './leaveInboxForm'
import { taskIdByEntity } from '../../app/workflowTasks'
import {
  useActOnLeaveTask,
  useLeaveBalances,
  useLeaveTasks,
  useMyEmployeeId,
  usePendingLeaveRequests,
} from './leaveInboxAdmin'

/**
 * Leave inbox: every pending leave request, for an approver (`hr.leave.read_all`). Row click
 * opens `LeavePanel` with that one request's detail — Approve or Reject (reject needs a typed
 * reason). The caller's own request never shows Approve (self-approval is also blocked
 * server-side with a 422); an over-balance request is still approvable, just flagged.
 */
export function LeaveInbox() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const { data: requestsData, isLoading, refetch } = usePendingLeaveRequests()
  const { data: tasksData } = useLeaveTasks()
  const { data: employeesData } = useEmployees()
  const { data: leaveTypesData } = useLeaveTypes()
  const { data: balancesData } = useLeaveBalances()
  const myEmployeeId = useMyEmployeeId()

  const actMutation = useActOnLeaveTask()

  const requests = requestsData ?? []
  const taskByEntity = useMemo(() => taskIdByEntity(tasksData), [tasksData])
  const employees = employeesData ?? []
  const leaveTypes = leaveTypesData ?? []
  const balances = balancesData ?? []

  const [panelRequestId, setPanelRequestId] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  function openPanel(requestId: string) {
    setPanelRequestId(requestId)
    setPanelOpen(true)
  }

  function closePanel() {
    setPanelOpen(false)
  }

  async function handleApprove(requestId: string) {
    const taskId = taskByEntity.get(requestId)
    if (!taskId) {
      toast.error("Couldn't approve request", "This request isn't assigned to you for approval.")
      return
    }
    try {
      await actMutation.mutateAsync({ taskId, data: { decision: 'approve' } })
    } catch (error) {
      handleMutationError(error, "Couldn't approve request")
      return
    }
    await refetch()
    toast.success('Request approved')
    closePanel()
  }

  async function handleReject(requestId: string, note: string) {
    const taskId = taskByEntity.get(requestId)
    if (!taskId) {
      toast.error("Couldn't reject request", "This request isn't assigned to you for approval.")
      return
    }
    try {
      await actMutation.mutateAsync({ taskId, data: { decision: 'reject', comment: note } })
    } catch (error) {
      handleMutationError(error, "Couldn't reject request")
      return
    }
    await refetch()
    toast.success('Request rejected')
    closePanel()
  }

  const panelRequest = requests.find((request) => request.id === panelRequestId) ?? null

  const columns = useMemo<DataGridColumn<LeaveRequestOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        filter: 'text',
        filterValue: (request) => employeeName(employees, request.employee_id),
        cell: (request) => employeeName(employees, request.employee_id),
      },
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
        id: 'requested',
        header: 'Requested',
        cell: (request) => formatAskedDate(request.created_at),
      },
    ],
    [employees, leaveTypes],
  )

  return (
    <PageLayout breadcrumb={['HR', 'Leave inbox']} title="Leave inbox" count={requests.length}>
      <DataGrid
        columns={columns}
        rows={requests}
        rowKey={(request) => request.id}
        loading={isLoading}
        onRowClick={(request) => openPanel(request.id)}
        searchPlaceholder="Filter by employee, type"
        pageSize={12}
        emptyLabel="No pending requests"
      />

      <LeavePanel
        request={panelRequest}
        open={panelOpen && panelRequest !== null}
        onOpenChange={setPanelOpen}
        employeeName={panelRequest ? employeeName(employees, panelRequest.employee_id) : ''}
        typeName={panelRequest ? leaveTypeName(leaveTypes, panelRequest.leave_type_code) : ''}
        leaveTypes={leaveTypes}
        balances={balances}
        isOwnRequest={Boolean(myEmployeeId) && panelRequest?.employee_id === myEmployeeId}
        onApprove={(requestId) => void handleApprove(requestId)}
        approving={actMutation.isPending}
        onReject={(requestId, note) => void handleReject(requestId, note)}
        rejecting={actMutation.isPending}
      />
    </PageLayout>
  )
}

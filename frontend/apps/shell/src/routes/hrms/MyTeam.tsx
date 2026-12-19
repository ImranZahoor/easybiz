import { useMemo, useState } from 'react'
import {
  Card,
  DataGrid,
  DetailList,
  PageLayout,
  SectionHeading,
  SidePanel,
  StatusChip,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import type { LeaveRequestOut, TeamMemberOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { usePositions } from './positionAdmin'
import { useLeaveTypes } from './leaveTypeAdmin'
import { useActOnLeaveTask, useLeaveBalances, useLeaveTasks, useMyEmployeeId } from './leaveInboxAdmin'
import { taskIdByEntity } from '../../app/workflowTasks'
import { LeavePanel } from './LeavePanel'
import { formatLeaveDateRange, formatWorkingDays, leaveTypeName } from './leaveInboxForm'
import { useMyReports, useMyReportsLeave } from './myTeamAdmin'
import {
  memberFullName,
  pendingRequests,
  relationshipLabel,
  summarizeTeamLeave,
  upcomingLeaveFor,
} from './myTeamForm'

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** A labelled summary count — muted caption over a large figure, in the house Card. */
function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <p className="text-small text-muted">{label}</p>
      <p className="text-figure font-bold text-ink">{value}</p>
    </Card>
  )
}

/**
 * My team (MSS): a manager's view of their reports. Three summary cards (off today, awaiting
 * approval, off next week), a roster of direct and indirect reports, and an Awaiting-approval list.
 * The reports and their leave come from the manager-scoped `/me/reports` endpoints (any employee
 * sees their own chain). Approve/Reject need `hr.leave.approve` and a report's balances need
 * `hr.leave.read_all`; both degrade to read-only/absent without the permission. A report's panel
 * shows upcoming leave and (when visible) balances — never contact details, per the design.
 */
export function MyTeam() {
  const today = todayISO()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canApprove = hasPermission('hr.leave.approve')

  const { data: reportsData, isLoading: reportsLoading } = useMyReports()
  const { data: teamLeaveData, isLoading: leaveLoading, refetch: refetchLeave } = useMyReportsLeave()
  const { data: tasksData } = useLeaveTasks()
  const { data: positionsData } = usePositions()
  const { data: leaveTypesData } = useLeaveTypes()
  const { data: balancesData } = useLeaveBalances()
  const myEmployeeId = useMyEmployeeId()

  const actMutation = useActOnLeaveTask()

  const reports = reportsData ?? []
  const teamLeave = teamLeaveData ?? []
  const taskByEntity = useMemo(() => taskIdByEntity(tasksData), [tasksData])
  const leaveTypes = leaveTypesData ?? []
  const balances = balancesData ?? []

  const positionNames = useMemo(
    () => new Map((positionsData ?? []).map((position) => [position.id, position.title])),
    [positionsData],
  )

  const summary = useMemo(() => summarizeTeamLeave(teamLeave, today), [teamLeave, today])
  const pending = useMemo(() => pendingRequests(teamLeave), [teamLeave])

  const [reportPanel, setReportPanel] = useState<TeamMemberOut | null>(null)
  const [requestPanelId, setRequestPanelId] = useState<string | null>(null)
  const [requestPanelOpen, setRequestPanelOpen] = useState(false)

  function openRequestPanel(requestId: string) {
    setRequestPanelId(requestId)
    setRequestPanelOpen(true)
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
    await refetchLeave()
    toast.success('Request approved')
    setRequestPanelOpen(false)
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
    await refetchLeave()
    toast.success('Request rejected')
    setRequestPanelOpen(false)
  }

  const rosterColumns = useMemo<DataGridColumn<TeamMemberOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        filter: 'text',
        filterValue: (member) => memberFullName(member),
        cell: (member) => <span className="font-semibold text-ink">{memberFullName(member)}</span>,
      },
      {
        id: 'relationship',
        header: 'Relationship',
        filter: 'select',
        filterValue: (member) => relationshipLabel(member, myEmployeeId),
        cell: (member) => relationshipLabel(member, myEmployeeId),
      },
      {
        id: 'position',
        header: 'Position',
        filter: 'text',
        filterValue: (member) => (member.position_id ? positionNames.get(member.position_id) ?? '—' : '—'),
        cell: (member) => (member.position_id ? positionNames.get(member.position_id) ?? '—' : '—'),
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (member) => (member.status === 'terminated' ? 'Terminated' : 'Active'),
        cell: (member) => <StatusChip status={member.status} />,
      },
    ],
    [myEmployeeId, positionNames],
  )

  const pendingColumns = useMemo<DataGridColumn<LeaveRequestOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        filter: 'text',
        filterValue: (request) => memberName(reports, request.employee_id),
        cell: (request) => memberName(reports, request.employee_id),
      },
      {
        id: 'type',
        header: 'Type',
        filter: 'select',
        filterValue: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
        cell: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
      },
      { id: 'dates', header: 'Dates', cell: (request) => formatLeaveDateRange(request) },
      {
        id: 'days',
        header: 'Days',
        mono: true,
        align: 'right',
        cell: (request) => formatWorkingDays(request.working_days),
      },
    ],
    [reports, leaveTypes],
  )

  const panelRequest = pending.find((request) => request.id === requestPanelId) ?? null
  const reportUpcoming = reportPanel ? upcomingLeaveFor(teamLeave, reportPanel.id, today) : []
  const reportBalances = reportPanel ? balances.filter((balance) => balance.employee_id === reportPanel.id) : []

  return (
    <PageLayout breadcrumb={['My team']} title="My team" count={reports.length}>
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Off today" value={summary.offToday} />
        <Stat label="Waiting for you" value={summary.awaiting} />
        <Stat label="Off next week" value={summary.offNextWeek} />
      </div>

      <section className="flex flex-col gap-3">
        <SectionHeading>Reports</SectionHeading>
        <DataGrid
          columns={rosterColumns}
          rows={reports}
          rowKey={(member) => member.id}
          loading={reportsLoading}
          onRowClick={setReportPanel}
          searchPlaceholder="Filter by name or position"
          pageSize={12}
          emptyLabel="No reports"
        />
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading>Awaiting approval</SectionHeading>
        <DataGrid
          columns={pendingColumns}
          rows={pending}
          rowKey={(request) => request.id}
          loading={leaveLoading}
          onRowClick={canApprove ? (request) => openRequestPanel(request.id) : undefined}
          searchPlaceholder="Filter by employee or type"
          pageSize={12}
          emptyLabel="Nothing awaiting approval"
        />
      </section>

      <SidePanel
        open={reportPanel !== null}
        onOpenChange={(open) => !open && setReportPanel(null)}
        eyebrow={reportPanel ? relationshipLabel(reportPanel, myEmployeeId) + ' report' : undefined}
        title={reportPanel ? memberFullName(reportPanel) : ''}
      >
        {reportPanel && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <SectionHeading>Upcoming leave</SectionHeading>
              {reportUpcoming.length === 0 ? (
                <p className="text-body text-muted">No upcoming leave.</p>
              ) : (
                reportUpcoming.map((request) => (
                  <div key={request.id} className="flex items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="text-body text-ink">{leaveTypeName(leaveTypes, request.leave_type_code)}</span>
                      <span className="text-small text-muted">{formatLeaveDateRange(request)}</span>
                    </div>
                    <StatusChip status={request.status} />
                  </div>
                ))
              )}
            </div>
            {reportBalances.length > 0 && (
              <div className="flex flex-col gap-3">
                <SectionHeading>Leave balances</SectionHeading>
                <DetailList
                  items={reportBalances.map((balance) => ({
                    key: balance.id,
                    label: `${leaveTypeNameById(leaveTypes, balance.leave_type_id)} · ${balance.year}`,
                    value: formatWorkingDays(balance.balance),
                  }))}
                />
              </div>
            )}
          </div>
        )}
      </SidePanel>

      <LeavePanel
        request={panelRequest}
        open={requestPanelOpen && panelRequest !== null}
        onOpenChange={setRequestPanelOpen}
        employeeName={panelRequest ? memberName(reports, panelRequest.employee_id) : ''}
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

/** A report's name from the roster list by employee id; `—` when not present (e.g. still loading). */
function memberName(reports: TeamMemberOut[], employeeId: string): string {
  const member = reports.find((candidate) => candidate.id === employeeId)
  return member ? memberFullName(member) : '—'
}

/** A leave type's name from its id (balances carry `leave_type_id`, not the code). */
function leaveTypeNameById(leaveTypes: { id: string; name: string }[], leaveTypeId: string): string {
  return leaveTypes.find((type) => type.id === leaveTypeId)?.name ?? '—'
}

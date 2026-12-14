import { useEffect, useState } from 'react'
import { Alert, Button, DetailList, SidePanel, StatusChip, TextArea } from '@easybiz/ui'
import type { LeaveBalanceOut, LeaveRequestOut, LeaveTypeOut } from '@easybiz/api-client'
import {
  balanceInfoFor,
  formatAskedDate,
  formatLeaveDateRange,
  formatWorkingDays,
  halfDayNote,
  type LeaveBalanceInfo,
} from './leaveInboxForm'

export interface LeavePanelProps {
  request: LeaveRequestOut | null
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeName: string
  typeName: string
  leaveTypes: LeaveTypeOut[]
  balances: LeaveBalanceOut[]
  /** Hides Approve — this is the caller's own request (self-approval is also blocked server-side). */
  isOwnRequest: boolean
  onApprove: (requestId: string) => void
  approving: boolean
  onReject: (requestId: string, note: string) => void
  rejecting: boolean
}

/**
 * The Leave inbox's right SidePanel: one pending request's detail (type, dates, days asked,
 * reason, and a balance projection), Approve (hidden for the caller's own request) and Reject
 * (needs a typed reason — the button stays disabled until one is entered).
 */
export function LeavePanel({
  request,
  open,
  onOpenChange,
  employeeName,
  typeName,
  leaveTypes,
  balances,
  isOwnRequest,
  onApprove,
  approving,
  onReject,
  rejecting,
}: LeavePanelProps) {
  const [reason, setReason] = useState('')

  // Clear the typed rejection reason whenever the panel's target request changes (including closing).
  useEffect(() => {
    setReason('')
  }, [request?.id])

  if (!request) {
    return <SidePanel open={open} onOpenChange={onOpenChange} title="Leave request" />
  }

  const balanceInfo: LeaveBalanceInfo | null = balanceInfoFor(request, leaveTypes, balances)
  const dates = formatLeaveDateRange(request)
  const note = halfDayNote(request)
  const canSubmitReject = reason.trim().length > 0

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      eyebrow={typeName}
      title={employeeName}
      status={<StatusChip status={request.status} />}
    >
      <div className="flex flex-col gap-4">
        <DetailList
          figure={{ value: `${formatWorkingDays(request.working_days)} days` }}
          items={[
            { key: 'dates', label: 'Dates', value: note ? `${dates} · ${note}` : dates },
            { key: 'asked', label: 'Asked', value: formatAskedDate(request.created_at) },
            { key: 'reason', label: 'Reason', value: request.reason || 'No reason given' },
            ...(balanceInfo
              ? [
                  {
                    key: 'balance',
                    label: 'Balance',
                    value: `${balanceInfo.before.toFixed(1)} now · ${balanceInfo.after.toFixed(1)} after`,
                  },
                ]
              : []),
          ]}
        />

        {balanceInfo?.overBalance && (
          <Alert variant="warn" title="Exceeds balance">
            Approving this leaves a balance of {balanceInfo.after.toFixed(1)} days.
          </Alert>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="leave-panel-reject-reason" className="text-label font-bold uppercase text-ink-soft">
            Reason for rejecting
          </label>
          <TextArea
            id="leave-panel-reject-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="What should they change?"
          />
          <p className="text-small text-muted">Required to reject.</p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button
            variant="secondary"
            loading={rejecting}
            disabled={!canSubmitReject}
            onClick={() => onReject(request.id, reason.trim())}
          >
            Reject
          </Button>
          {!isOwnRequest && (
            <Button loading={approving} onClick={() => onApprove(request.id)}>
              Approve
            </Button>
          )}
        </div>
      </div>
    </SidePanel>
  )
}

import { useState } from 'react'
import { Alert, Button, DetailList, SidePanel, StatusChip, TextArea } from '@easybiz/ui'
import type { EntryOut } from '@easybiz/api-client'
import { formatHours, formatWorkDate } from './entries'

export interface EntryPanelProps {
  entry: EntryOut | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Set when THIS entry's approve is currently blocked — "Over your approval
   * limit" (server-denied, reactive) or "Your own entry" (client-known).
   * Rendered as a warn box; `undefined` renders no warn box.
   */
  blockedReason?: string
  onReject: (entryId: string, reason: string) => void
  rejecting?: boolean
}

/**
 * The right SidePanel detail for the Review queue's selected entry: status +
 * hours figure, a project/note detail list, a warn box when this entry's
 * approve is blocked, and a Reject action with an optional reason.
 *
 * `EntryOut` carries no submitted-at timestamp or audit history, so the
 * "Submitted" detail item and the design's HISTORY list can't be populated
 * from real data — this intentionally shows only fields the API returns
 * rather than inventing timestamps (see task-3-report.md for the limitation).
 */
export function EntryPanel({ entry, open, onOpenChange, blockedReason, onReject, rejecting }: EntryPanelProps) {
  const [reason, setReason] = useState('')

  if (!entry) {
    return <SidePanel open={open} onOpenChange={onOpenChange} title="Entry" />
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={`Entry · ${formatWorkDate(entry.work_date)}`}
      description={entry.user_id}
    >
      <div className="flex flex-col gap-4">
        <StatusChip status={entry.status} />
        <DetailList
          figure={{ value: `${formatHours(entry.hours)} hours` }}
          items={[
            {
              key: 'project',
              label: 'Project',
              value: <span className="font-mono text-data-number">{entry.project_id}</span>,
            },
            { key: 'note', label: 'Note', value: entry.note || 'No note' },
            { key: 'submitted', label: 'Submitted', value: 'Submitted' },
          ]}
        />
        {blockedReason && (
          <Alert variant="warn" title={blockedReason}>
            Another approver must approve it.
          </Alert>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="entry-panel-reject-reason" className="text-label font-bold uppercase text-ink-soft">
            Reason (optional)
          </label>
          <TextArea
            id="entry-panel-reject-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why is this being rejected?"
          />
        </div>
        <Button
          variant="danger"
          size="sm"
          loading={rejecting}
          onClick={() => onReject(entry.id, reason)}
          className="self-start"
        >
          Reject
        </Button>
      </div>
    </SidePanel>
  )
}

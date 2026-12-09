import { useState } from 'react'
import { Alert, Button, DetailList, SidePanel, StatusChip, TextArea } from '@easybiz/ui'
import type { EntryOut } from '@easybiz/api-client'
import { formatHours, formatTimestamp, formatWorkDate } from './entries'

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
  /** False when the viewer can't reject this entry (their own time — blocked server-side); hides the reject UI. */
  canReject?: boolean
  onReject: (entryId: string, reason: string) => void
  rejecting?: boolean
}

/**
 * The right SidePanel detail for the Review queue's selected entry: status +
 * hours figure, a project/note/submitted detail list, a warn box when this
 * entry's approve is blocked, a Reject action with an optional reason, and a
 * HISTORY list of the entry's transitions (draft → submitted → reviewed).
 */
export function EntryPanel({ entry, open, onOpenChange, blockedReason, canReject = true, onReject, rejecting }: EntryPanelProps) {
  const [reason, setReason] = useState('')

  if (!entry) {
    return <SidePanel open={open} onOpenChange={onOpenChange} title="Entry" />
  }

  // Newest first: a review (if any), then submission (if any), then the draft's creation.
  const history: { key: string; label: string; at: string }[] = []
  if (entry.reviewed_at) {
    history.push({
      key: 'reviewed',
      label: `${entry.status === 'approved' ? 'Approved' : 'Rejected'} by ${entry.reviewed_by?.label ?? 'a reviewer'}`,
      at: entry.reviewed_at,
    })
  }
  if (entry.submitted_at) {
    history.push({ key: 'submitted', label: `Submitted by ${entry.user.label}`, at: entry.submitted_at })
  }
  history.push({ key: 'created', label: 'Draft created', at: entry.created_at })

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      eyebrow={`Entry · ${formatWorkDate(entry.work_date)}`}
      title={entry.user.label}
      status={<StatusChip status={entry.status} />}
    >
      <div className="flex flex-col gap-4">
        <DetailList
          figure={{ value: `${formatHours(entry.hours)} hours` }}
          items={[
            {
              key: 'project',
              label: 'Project',
              value: <span className="font-mono text-data-number">{entry.project.label}</span>,
            },
            { key: 'note', label: 'Note', value: entry.note || 'No note' },
            ...(entry.submitted_at
              ? [{ key: 'submitted', label: 'Submitted', value: formatTimestamp(entry.submitted_at) }]
              : []),
          ]}
        />
        {blockedReason && (
          <Alert variant="warn" title={blockedReason}>
            Another approver must approve it.
          </Alert>
        )}
        {canReject && (
          <>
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
          </>
        )}

        <section className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="text-label font-bold uppercase text-muted">History</h3>
          <ul className="flex flex-col gap-1.5">
            {history.map((event) => (
              <li key={event.key} className="flex items-baseline justify-between gap-3 text-small">
                <span className="text-ink">{event.label}</span>
                <span className="shrink-0 font-mono text-muted">{formatTimestamp(event.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SidePanel>
  )
}

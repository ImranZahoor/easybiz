import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, DataGrid, PageLayout, useToast, type DataGridColumn } from '@easybiz/ui'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { taskIdByEntity } from '../../app/workflowTasks'
import { EntryPanel } from './EntryPanel'
import {
  canApprove,
  formatHours,
  formatWorkDate,
  formatWorkDateRange,
  sumHours,
  useActOnEntryTask,
  useReviewableEntries,
  useReviewTasks,
} from './entries'

/**
 * The flagship approver screen: every submitted entry, bulk + per-row
 * approve/reject, policy-gated per `canApprove` (own-entry pre-disabled
 * client-side) plus a reactive per-row denial when the server's ABAC rejects
 * an approve (over the approver's `approval_limit` — not readable client-side).
 *
 * Clicking anywhere on a row (except its checkbox and action buttons) opens
 * `EntryPanel` with that entry's detail — kept independent of the
 * bulk-selection checkboxes, since the (modal) SidePanel aria-hides the rest
 * of the page while open and would otherwise make a second row's checkbox
 * unreachable mid multi-select. "Approve selected" approves every selected
 * *approvable* entry, then clears the selection and refetches the list.
 */
export function ReviewQueue() {
  const { me } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, isLoading, refetch } = useReviewableEntries()
  const { data: tasksData } = useReviewTasks()
  const actMutation = useActOnEntryTask()

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [approvingIds, setApprovingIds] = useState<Set<string>>(new Set())
  const [bulkApproving, setBulkApproving] = useState(false)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [panelEntryId, setPanelEntryId] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  const entries = data ?? []
  const taskByEntity = useMemo(() => taskIdByEntity(tasksData), [tasksData])
  const viewer = useMemo(() => (me ? { id: me.id } : null), [me])

  function blockedReasonFor(entry: EntryOut): string | undefined {
    if (viewer && !canApprove(entry, viewer).ok) return 'Your own entry'
    return undefined
  }

  /**
   * Approves one entry by acting on its workflow task; a 401 redirects to login, anything else
   * (incl. an entry not assigned to this viewer) surfaces a toast. The entry stays put on failure.
   */
  async function approveEntry(entryId: string) {
    const taskId = taskByEntity.get(entryId)
    if (!taskId) {
      toast.error("Couldn't approve entry", "This entry isn't assigned to you for approval.")
      return
    }
    try {
      await actMutation.mutateAsync({ taskId, data: { decision: 'approve' } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        navigate('/login')
        return
      }
      toast.error("Couldn't approve entry", 'Something went wrong — the entry is unchanged. Please try again.')
    }
  }

  async function handleRowApprove(entryId: string) {
    // Guard against a fast double-click firing two concurrent approves for the same row
    // (the button is also disabled while in flight, below — belt and suspenders).
    if (approvingIds.has(entryId)) return
    setApprovingIds((prev) => new Set(prev).add(entryId))
    try {
      await approveEntry(entryId)
      await refetch()
    } finally {
      setApprovingIds((prev) => {
        const next = new Set(prev)
        next.delete(entryId)
        return next
      })
    }
  }

  async function handleApproveSelected() {
    const approvableIds = entries
      .filter((entry) => selectedIds.has(entry.id) && !blockedReasonFor(entry))
      .map((entry) => entry.id)
    if (approvableIds.length === 0) return

    setBulkApproving(true)
    try {
      await Promise.all(approvableIds.map((id) => approveEntry(id)))
    } finally {
      setBulkApproving(false)
    }
    setSelectedIds(new Set())
    await refetch()
  }

  async function handleReject(entryId: string, reason?: string) {
    const taskId = taskByEntity.get(entryId)
    if (!taskId) {
      toast.error("Couldn't reject entry", "This entry isn't assigned to you for approval.")
      return
    }
    setRejectingId(entryId)
    try {
      await actMutation.mutateAsync({ taskId, data: { decision: 'reject', comment: reason || '' } })
      if (panelEntryId === entryId) setPanelOpen(false)
      await refetch()
    } catch {
      // Surface the failure instead of letting it propagate unhandled — the entry
      // stays put so the approver can retry.
      toast.error("Couldn't reject entry", 'Something went wrong — the entry is unchanged. Please try again.')
    } finally {
      setRejectingId(null)
    }
  }

  // Bulk-selection checkboxes drive ONLY the selection toolbar/"Approve selected" — they must
  // never also pop the (modal) EntryPanel: Radix's SidePanel aria-hides the rest of the page
  // while open, which would make a second row's checkbox unreachable mid multi-select.
  function handleSelectionChange(rows: EntryOut[]) {
    setSelectedIds(new Set(rows.map((row) => row.id)))
  }

  /** Opens the detail panel for one entry — triggered by clicking its note, not by selecting it. */
  function openPanel(entryId: string) {
    setPanelEntryId(entryId)
    setPanelOpen(true)
  }

  const selectedEntries = entries.filter((entry) => selectedIds.has(entry.id))
  const panelEntry = entries.find((entry) => entry.id === panelEntryId) ?? null

  const columns = useMemo<DataGridColumn<EntryOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        cell: (entry) => entry.user.label,
        sortable: true,
        sortValue: (entry) => entry.user.label,
        filterValue: (entry) => entry.user.label,
        filter: 'text',
      },
      {
        id: 'project',
        header: 'Project',
        cell: (entry) => entry.project.label,
        filterValue: (entry) => entry.project.label,
        filter: 'text',
      },
      {
        id: 'date',
        header: 'Date',
        cell: (entry) => formatWorkDate(entry.work_date),
        sortable: true,
        sortValue: (entry) => entry.work_date,
      },
      {
        id: 'hours',
        header: 'Hours',
        mono: true,
        align: 'right',
        cell: (entry) => formatHours(entry.hours),
        sortable: true,
        sortValue: (entry) => Number(entry.hours),
      },
      {
        id: 'note',
        header: 'Note',
        cell: (entry) => entry.note || '—',
        filterValue: (entry) => entry.note ?? '',
      },
      {
        id: 'decision',
        header: 'Decision',
        cell: (entry) => {
          const reason = blockedReasonFor(entry)
          const approving = approvingIds.has(entry.id)
          // Reviewing your own time is blocked server-side for BOTH approve and reject,
          // so disable reject on an own entry too (approve is also blocked when over-limit).
          const ownEntry = Boolean(viewer) && !canApprove(entry, viewer!).ok
          return (
            // Stop the action buttons from bubbling to the row click (which opens the panel).
            <div
              className="flex items-center justify-end gap-2"
              onClick={(event) => event.stopPropagation()}
            >
              {reason && <span className="text-small text-muted">{reason}</span>}
              <Button
                variant="secondary"
                size="sm"
                loading={rejectingId === entry.id}
                disabled={ownEntry}
                onClick={() => handleReject(entry.id)}
              >
                Reject
              </Button>
              <Button
                variant="accent-outline"
                size="sm"
                loading={approving}
                disabled={Boolean(reason)}
                onClick={() => handleRowApprove(entry.id)}
              >
                Approve
              </Button>
            </div>
          )
        },
      },
    ],
    [viewer, approvingIds, rejectingId],
  )

  const dateRange = formatWorkDateRange(entries)

  return (
    <PageLayout
      breadcrumb={['Timesheets', 'Review queue']}
      title="Review queue"
      subtitle={
        <p className="text-small text-muted">
          {dateRange ? `${dateRange} · ` : ''}
          {entries.length} waiting · {sumHours(entries).toFixed(1)} h
        </p>
      }
    >
      <DataGrid
        columns={columns}
        rows={entries}
        rowKey={(entry) => entry.id}
        selectable
        isRowSelectable={(entry) => !viewer || canApprove(entry, viewer).ok}
        selectedKeys={selectedIds}
        onSelectionChange={handleSelectionChange}
        onRowClick={(entry) => openPanel(entry.id)}
        searchPlaceholder="Filter by employee, project, note"
        loading={isLoading}
        emptyLabel="Nothing is waiting for your review"
        bulkActions={
          <>
            <span className="text-body">· {sumHours(selectedEntries).toFixed(1)} h</span>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
            <Button size="sm" loading={bulkApproving} onClick={handleApproveSelected}>
              Approve selected
            </Button>
          </>
        }
      />

      <EntryPanel
        entry={panelEntry}
        open={panelOpen && panelEntry !== null}
        onOpenChange={setPanelOpen}
        blockedReason={panelEntry ? blockedReasonFor(panelEntry) : undefined}
        canReject={!panelEntry || !viewer || canApprove(panelEntry, viewer).ok}
        onReject={handleReject}
        rejecting={panelEntry !== null && rejectingId === panelEntry.id}
      />
    </PageLayout>
  )
}

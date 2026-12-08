import { useEffect, useState } from 'react'
import { Alert, Button, DetailList, Field, Input, SidePanel, StatusChip, TextArea, useToast } from '@easybiz/ui'
import { ApiError, type EntryOut } from '@easybiz/api-client'
import { formatHours, formatWorkDate, useSubmitEntry, useUpdateEntry } from './entries'
import type { ProjectRef } from './timeGridModel'

export interface CellPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: ProjectRef
  dayISO: string
  entry: EntryOut | null
  /** Set for a `multiple` cell — every entry summed into it, listed read-only. */
  entries?: EntryOut[]
  /** Awaited after a successful Save/Submit — the grid's week refetch. */
  onSaved: () => void
}

/**
 * The right SidePanel for one TimeGrid cell. A draft/rejected entry is editable here — hours
 * and **note** (the inline grid cell only edits hours) — with Save and Submit actions. A
 * submitted/approved entry, or a `multiple` cell (several entries summed into one cell), is
 * read-only. This is where notes are edited, replacing the old Log-time dialog for that job.
 */
export function CellPanel({ open, onOpenChange, project, dayISO, entry, entries, onSaved }: CellPanelProps) {
  const toast = useToast()
  const updateEntry = useUpdateEntry()
  const submitEntry = useSubmitEntry()

  const [hours, setHours] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    setHours(entry ? formatHours(entry.hours) : '')
    setNote(entry?.note ?? '')
    setFormError(null)
  }, [entry?.id, entry?.hours, entry?.note, open])

  const title = `${project.label} · ${formatWorkDate(dayISO)}`
  const editable = Boolean(entry) && !entries && (entry!.status === 'draft' || entry!.status === 'rejected')

  function surfaceError(error: unknown, fallback: string) {
    setFormError(error instanceof ApiError ? error.detail : fallback)
  }

  async function handleSave() {
    if (!entry) return
    const parsed = Number.parseFloat(hours.trim())
    if (Number.isNaN(parsed) || parsed <= 0) {
      setFormError('Enter hours as a number, e.g. 7.5')
      return
    }
    setFormError(null)
    try {
      await updateEntry.mutateAsync({ entryId: entry.id, data: { hours: parsed, note } })
      onSaved()
      onOpenChange(false)
      toast.success('Entry saved')
    } catch (error) {
      surfaceError(error, "Couldn't save entry")
    }
  }

  async function handleSubmit() {
    if (!entry) return
    setFormError(null)
    try {
      await submitEntry.mutateAsync({ entryId: entry.id })
      onSaved()
      onOpenChange(false)
      toast.success('Entry submitted')
    } catch (error) {
      surfaceError(error, "Couldn't submit entry")
    }
  }

  // Multiple-entry cell: the grid sums these into one cell and locks it — list them read-only.
  if (entries && entries.length > 0) {
    return (
      <SidePanel open={open} onOpenChange={onOpenChange} title={title} description="Multiple entries — the grid shows their sum">
        <ul className="flex flex-col gap-2">
          {entries.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 text-body">
              <StatusChip status={item.status} />
              <span className="font-mono text-data-number">{formatHours(item.hours)} h</span>
            </li>
          ))}
        </ul>
      </SidePanel>
    )
  }

  if (!entry) {
    return <SidePanel open={open} onOpenChange={onOpenChange} title={title} />
  }

  if (!editable) {
    return (
      <SidePanel open={open} onOpenChange={onOpenChange} title={title}>
        <div className="flex flex-col gap-4">
          <StatusChip status={entry.status} />
          <DetailList
            figure={{ value: `${formatHours(entry.hours)} hours` }}
            items={[{ key: 'note', label: 'Note', value: entry.note || 'No note' }]}
          />
        </div>
      </SidePanel>
    )
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      onConfirm={() => void handleSave()}
      footer={
        <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" size="sm" loading={updateEntry.isPending} onClick={() => void handleSave()}>
            Save
          </Button>
          <Button variant="primary" size="sm" loading={submitEntry.isPending} onClick={() => void handleSubmit()}>
            Submit
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <StatusChip status={entry.status} />
        {formError && <Alert variant="warn">{formError}</Alert>}
        <Field label="Hours" help="One decimal place, e.g. 7.5">
          <Input type="text" inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} />
        </Field>
        <Field label="Note" help="Optional">
          <TextArea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did you work on?" />
        </Field>
      </div>
    </SidePanel>
  )
}

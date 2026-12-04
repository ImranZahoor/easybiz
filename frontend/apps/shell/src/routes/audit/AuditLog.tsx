import { useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import {
  Button,
  DataGrid,
  Field,
  Input,
  PageHeader,
  SidePanel,
  type DataGridColumn,
} from '@easybiz/ui'
import type { AuditOut } from '@easybiz/api-client'
import { auditRowJson, auditTarget, formatAuditTime, useActorEmails, useAuditLog } from './auditAdmin'

/** Read-only tenant audit trail: who did what, newest first (server caps at 200 rows). */
export function AuditLog() {
  const { hasPermission } = useAuth()
  const canReadUsers = hasPermission('core.user.read')
  const { data, isLoading } = useAuditLog()
  const actorEmails = useActorEmails(canReadUsers)
  const [detailRow, setDetailRow] = useState<AuditOut | null>(null)
  const [copied, setCopied] = useState(false)

  const rows = data ?? []

  /** `—` for an unattributed action, the resolved email when known, else the raw actor id. */
  function actorLabel(row: AuditOut): string {
    if (row.actor_id === null) return '—'
    return actorEmails.get(row.actor_id) ?? row.actor_id
  }

  async function handleCopy(row: AuditOut) {
    // Clipboard can reject (denied / insecure context) — the detail fields stay readable regardless.
    try {
      await navigator.clipboard.writeText(auditRowJson(row))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const columns = useMemo<DataGridColumn<AuditOut>[]>(
    () => [
      {
        id: 'time',
        header: 'Time',
        sortable: true,
        sortValue: (row) => row.at,
        cell: (row) => formatAuditTime(row.at),
      },
      {
        id: 'actor',
        header: 'Actor',
        filterValue: (row) => actorLabel(row),
        filter: 'text',
        cell: (row) => actorLabel(row),
      },
      {
        id: 'action',
        header: 'Action',
        mono: true,
        sortable: true,
        sortValue: (row) => row.action,
        filterValue: (row) => row.action,
        filter: 'select',
        cell: (row) => row.action,
      },
      {
        id: 'target',
        header: 'Target',
        filterValue: (row) => auditTarget(row),
        filter: 'text',
        cell: (row) => auditTarget(row),
      },
    ],
    // actorLabel closes over actorEmails — rebuild the column model when the map resolves.
    [actorEmails],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'Audit log']} title="Audit log" count={rows.length} />

      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(row) => `${row.at}-${row.action}-${row.actor_id}-${row.entity_id}`}
        loading={isLoading}
        onRowClick={(row) => {
          setCopied(false)
          setDetailRow(row)
        }}
        searchPlaceholder="Filter by actor, action, target"
        emptyLabel="No audit events"
      />

      <SidePanel
        open={detailRow !== null}
        onOpenChange={(open) => !open && setDetailRow(null)}
        title="Audit event"
      >
        {detailRow && (
          <div className="flex flex-col gap-4">
            <Field label="Time">
              <Input readOnly value={formatAuditTime(detailRow.at)} />
            </Field>
            <Field label="Actor">
              <Input readOnly value={actorLabel(detailRow)} />
            </Field>
            <Field label="Action">
              <Input readOnly value={detailRow.action} className="font-mono" />
            </Field>
            <Field label="Entity">
              <Input readOnly value={detailRow.entity} />
            </Field>
            <Field label="Entity ID">
              <Input readOnly value={detailRow.entity_id || '—'} className="font-mono" />
            </Field>
            <Button variant="secondary" onClick={() => void handleCopy(detailRow)}>
              {copied ? 'Copied' : 'Copy as JSON'}
            </Button>
          </div>
        )}
      </SidePanel>
    </div>
  )
}

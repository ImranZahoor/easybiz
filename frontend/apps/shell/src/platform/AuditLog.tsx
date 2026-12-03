import { useMemo } from 'react'
import { DataGrid, PageHeader, type DataGridColumn } from '@easybiz/ui'
import type { PlatformAuditOut } from '@easybiz/api-client'
import { auditDetailSummary, formatAuditTime, useAuditLog } from './audit'

/** Read-only platform audit trail: operator actions, newest first (server caps at 200 rows). */
export function AuditLog() {
  const { data, isLoading } = useAuditLog()

  const rows = data ?? []

  // Stable identity (helpers only, no captured state) — DataGrid keeps its column model warm.
  const columns = useMemo<DataGridColumn<PlatformAuditOut>[]>(
    () => [
      {
        id: 'time',
        header: 'Time',
        sortable: true,
        sortValue: (row) => row.at,
        cell: (row) => formatAuditTime(row.at),
      },
      {
        id: 'operator',
        header: 'Operator',
        filterValue: (row) => row.actor_email,
        filter: 'text',
        cell: (row) => row.actor_email,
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
        filterValue: (row) => row.target,
        filter: 'text',
        cell: (row) => row.target,
      },
      {
        id: 'detail',
        header: 'Detail',
        cell: (row) => auditDetailSummary(row.detail),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Platform audit log" />

      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(row) => `${row.at}-${row.action}-${row.actor_email}-${row.target}`}
        loading={isLoading}
        searchPlaceholder="Filter by operator, action, target"
        emptyLabel="No audit events"
      />
    </div>
  )
}

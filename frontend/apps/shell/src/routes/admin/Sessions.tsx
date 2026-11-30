import { useState } from 'react'
import { Button, DataTable, PageHeader, type DataTableColumn } from '@easybiz/ui'
import type { SessionOut } from '@easybiz/api-client'
import { formatSessionDate, useDeleteSession, useLogoutAll, useSessions } from './authSessions'

/**
 * The caller's own active sessions, one per refresh family. `user_agent` is
 * attacker-set text (the client's `User-Agent` header, stored verbatim server-side) —
 * it's rendered below as plain JSX text, which React escapes automatically; it must
 * never be passed through `dangerouslySetInnerHTML`.
 */
export function Sessions() {
  const { data, isLoading, refetch } = useSessions()
  const deleteSession = useDeleteSession()
  const logoutAll = useLogoutAll()

  const [revokingFamily, setRevokingFamily] = useState<string | null>(null)
  const [loggingOutAll, setLoggingOutAll] = useState(false)

  const sessions = data ?? []

  async function handleRevoke(family: string) {
    setRevokingFamily(family)
    try {
      await deleteSession.mutateAsync({ family })
      await refetch()
    } finally {
      setRevokingFamily(null)
    }
  }

  async function handleLogoutAll() {
    setLoggingOutAll(true)
    try {
      await logoutAll.mutateAsync()
      await refetch()
    } finally {
      setLoggingOutAll(false)
    }
  }

  const columns: DataTableColumn<SessionOut>[] = [
    {
      key: 'device',
      header: 'Device',
      render: (session) => (
        <div className="flex flex-col">
          <span className="text-ink">{session.user_agent || 'Unknown device'}</span>
          {session.current && (
            <span className="text-small font-medium text-accent-ink">This device</span>
          )}
        </div>
      ),
    },
    { key: 'ip', header: 'IP', mono: true, render: (session) => session.ip ?? '—' },
    { key: 'started', header: 'Started', render: (session) => formatSessionDate(session.created_at) },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (session) => (
        <Button
          variant="secondary"
          size="sm"
          loading={revokingFamily === session.family}
          onClick={() => handleRevoke(session.family)}
        >
          Revoke
        </Button>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={['Account', 'Sessions']}
        title="Sessions"
        actions={
          <Button variant="danger" loading={loggingOutAll} onClick={() => void handleLogoutAll()}>
            Log out everywhere
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={sessions}
        rowKey={(session) => session.family}
        loading={isLoading}
        emptyLabel="No active sessions"
      />
    </div>
  )
}

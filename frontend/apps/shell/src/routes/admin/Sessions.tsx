import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, DataGrid, Input, PageHeader, Toast, type DataGridColumn } from '@easybiz/ui'
import { ApiError, type SessionOut } from '@easybiz/api-client'
import { formatSessionDate, useDeleteSession, useLogoutAll, useSessions } from './authSessions'

/**
 * The caller's own active sessions, one per refresh family. `user_agent` is
 * attacker-set text (the client's `User-Agent` header, stored verbatim server-side) —
 * it's rendered below as plain JSX text, which React escapes automatically; it must
 * never be passed through `dangerouslySetInnerHTML`.
 */
export function Sessions() {
  const navigate = useNavigate()
  const { data, isLoading, refetch } = useSessions()
  const deleteSession = useDeleteSession()
  const logoutAll = useLogoutAll()

  const [revokingFamily, setRevokingFamily] = useState<string | null>(null)
  const [loggingOutAll, setLoggingOutAll] = useState(false)
  const [errorToastTitle, setErrorToastTitle] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const sessions = data ?? []

  /** 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    setErrorToastTitle(title)
  }

  async function handleRevoke(family: string) {
    setRevokingFamily(family)
    try {
      await deleteSession.mutateAsync({ family })
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't revoke session")
    } finally {
      setRevokingFamily(null)
    }
  }

  async function handleLogoutAll() {
    setLoggingOutAll(true)
    try {
      await logoutAll.mutateAsync()
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't log out everywhere")
    } finally {
      setLoggingOutAll(false)
    }
  }

  const columns = useMemo<DataGridColumn<SessionOut>[]>(
    () => [
      {
        id: 'device',
        header: 'Device',
        sortable: true,
        sortValue: (session) => session.user_agent || 'Unknown device',
        filterValue: (session) => session.user_agent || '',
        cell: (session) => (
          <div className="flex flex-col">
            <span className="text-ink">{session.user_agent || 'Unknown device'}</span>
            {session.current && (
              <span className="text-small font-medium text-accent-ink">This device</span>
            )}
          </div>
        ),
      },
      {
        id: 'ip',
        header: 'IP',
        mono: true,
        filterValue: (session) => session.ip ?? '',
        cell: (session) => session.ip ?? '—',
      },
      {
        id: 'started',
        header: 'Started',
        sortable: true,
        sortValue: (session) => session.created_at,
        cell: (session) => formatSessionDate(session.created_at),
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (session) => (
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
    ],
    [revokingFamily],
  )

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

      <div className="flex justify-end">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter by device or IP"
          aria-label="Filter sessions"
          className="max-w-xs"
        />
      </div>

      <DataGrid
        columns={columns}
        rows={sessions}
        rowKey={(session) => session.family}
        loading={isLoading}
        globalFilter={filter}
        emptyLabel="No active sessions"
      />

      <Toast
        open={errorToastTitle !== null}
        onOpenChange={(open) => !open && setErrorToastTitle(null)}
        variant="warn"
        title={errorToastTitle ?? ''}
        description="Something went wrong. Please try again."
      />
    </div>
  )
}

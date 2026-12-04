import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Button,
  DataGrid,
  DialogFooter,
  PageHeader,
  SidePanel,
  StatusChip,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type ApiKeyOut } from '@easybiz/api-client'
import {
  formatApiKeyDate,
  keyStatus,
  maskKey,
  useApiKeys,
  useInvalidateApiKeys,
  useRevokeApiKey,
} from './apiKeyAdmin'

interface ToastState {
  title: string
  description?: string
}

/** Tenant API keys: a masked list with per-key revoke. The create flow lands in a follow-up task. */
export function ApiKeys() {
  const navigate = useNavigate()
  const { data, isLoading } = useApiKeys()
  const revokeKey = useRevokeApiKey()
  const invalidateApiKeys = useInvalidateApiKeys()
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyOut | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)

  const keys = useMemo(() => data ?? [], [data])

  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setToast({ title, description })
  }

  async function confirmRevoke() {
    if (!revokeTarget) return
    try {
      await revokeKey.mutateAsync({ keyId: revokeTarget.id })
      await invalidateApiKeys()
      setRevokeTarget(null)
    } catch (error) {
      handleMutationError(error, "Couldn't revoke key")
    }
  }

  const columns = useMemo<DataGridColumn<ApiKeyOut>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        cell: (key) => key.name,
        sortable: true,
        sortValue: (key) => key.name,
        filterValue: (key) => `${key.name} ${key.prefix}`,
      },
      { id: 'key', header: 'Key', cell: (key) => maskKey(key.prefix), mono: true },
      {
        id: 'permissions',
        header: 'Permissions',
        align: 'right',
        cell: (key) => (key.permissions.length === 0 ? 'None' : String(key.permissions.length)),
      },
      { id: 'scope', header: 'Scope', cell: (key) => (key.scope === 'write' ? 'Read/Write' : 'Read') },
      { id: 'status', header: 'Status', cell: (key) => <StatusChip status={keyStatus(key)} /> },
      { id: 'created', header: 'Created', cell: (key) => formatApiKeyDate(key.created_at) },
      { id: 'last_used', header: 'Last used', cell: (key) => formatApiKeyDate(key.last_used_at) },
      { id: 'expires', header: 'Expires', cell: (key) => formatApiKeyDate(key.expires_at) },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (key) =>
          keyStatus(key) === 'active' ? (
            <Button variant="danger-link" size="sm" onClick={() => setRevokeTarget(key)}>
              Revoke…
            </Button>
          ) : null,
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'API keys']} title="API keys" count={keys.length} />

      <DataGrid
        columns={columns}
        rows={keys}
        rowKey={(key) => key.id}
        loading={isLoading}
        searchPlaceholder="Filter by name or prefix"
        emptyLabel="No API keys yet"
      />

      <SidePanel
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title={revokeTarget ? `Revoke ${revokeTarget.name}` : 'Revoke key'}
        onConfirm={() => void confirmRevoke()}
        footer={
          <DialogFooter
            primaryLabel="Revoke key"
            primaryVariant="danger"
            primaryLoading={revokeKey.isPending}
            onCancel={() => setRevokeTarget(null)}
            onPrimary={() => void confirmRevoke()}
          />
        }
      >
        <Alert variant="warn" title="This can't be undone">
          Applications or agents using this key will stop working immediately.
        </Alert>
      </SidePanel>

      <Toast
        open={toast !== null}
        onOpenChange={(open) => !open && setToast(null)}
        variant="warn"
        title={toast?.title ?? ''}
        description={toast?.description}
      />
    </div>
  )
}

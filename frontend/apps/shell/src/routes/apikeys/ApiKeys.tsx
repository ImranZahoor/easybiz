import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import {
  Alert,
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageHeader,
  Select,
  SidePanel,
  StatusChip,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type ApiKeyCreatedOut, type ApiKeyOut } from '@easybiz/api-client'
import {
  formatApiKeyDate,
  keyStatus,
  maskKey,
  useApiKeys,
  useCreateApiKey,
  useInvalidateApiKeys,
  usePermissionCatalog,
  useRevokeApiKey,
} from './apiKeyAdmin'

interface ToastState {
  title: string
  description?: string
}

const SCOPE_OPTIONS = [
  { value: 'read', label: 'Read' },
  { value: 'write', label: 'Read/Write' },
]

/**
 * Tenant API keys: a masked list with per-key revoke and a create flow that surfaces the
 * one-time secret. The permission picker needs `core.role.read`; absent it, a key can still
 * be minted with no permissions.
 */
export function ApiKeys() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const canPickPermissions = hasPermission('core.role.read')
  const { data, isLoading } = useApiKeys()
  const revokeKey = useRevokeApiKey()
  const createKey = useCreateApiKey()
  const invalidateApiKeys = useInvalidateApiKeys()
  const catalog = usePermissionCatalog(canPickPermissions)

  const [revokeTarget, setRevokeTarget] = useState<ApiKeyOut | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [scope, setScope] = useState('read')
  const [expiresOn, setExpiresOn] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [created, setCreated] = useState<ApiKeyCreatedOut | null>(null)
  const [copied, setCopied] = useState(false)

  const keys = useMemo(() => data ?? [], [data])

  // Offer only permissions the creator can actually grant (the backend enforces ⊆ and 422s otherwise).
  const grantableGroups = useMemo(
    () =>
      (catalog.data ?? [])
        .map((group) => ({
          module: group.module,
          permissions: group.permissions.filter((item) => hasPermission(item.code)),
        }))
        .filter((group) => group.permissions.length > 0),
    [catalog.data, hasPermission],
  )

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

  function openAdd() {
    setName('')
    setScope('read')
    setExpiresOn('')
    setPicked(new Set())
    setCreated(null)
    setCopied(false)
    setAddOpen(true)
  }

  function togglePermission(code: string, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(code)
      else next.delete(code)
      return next
    })
  }

  function closeAdd() {
    // Drop the one-time secret from memory as soon as the panel closes.
    setAddOpen(false)
    setCreated(null)
    setCopied(false)
  }

  async function handleCreate() {
    // The disabled button can't re-fire, but Ctrl/Cmd+Enter bypasses it — guard against a
    // double-submit that would mint a second (invisible, secret-never-shown) key.
    if (name.trim().length === 0 || createKey.isPending) return
    try {
      const result = await createKey.mutateAsync({
        data: {
          name: name.trim(),
          permissions: [...picked],
          scope,
          expires_at: expiresOn === '' ? null : `${expiresOn}T00:00:00Z`,
        },
      })
      await invalidateApiKeys()
      setCreated(result)
    } catch (error) {
      handleMutationError(error, "Couldn't create key")
    }
  }

  async function handleCopySecret(secret: string) {
    // Clipboard can reject (denied / insecure context) — the field stays select-on-focus as a fallback.
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
    } catch {
      setCopied(false)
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
        actions={<Button onClick={openAdd}>New key</Button>}
        emptyLabel="No API keys yet"
      />

      <SidePanel
        open={addOpen}
        onOpenChange={(open) => !open && closeAdd()}
        title="New API key"
        onConfirm={created === null && name.trim().length > 0 ? () => void handleCreate() : undefined}
        footer={
          created === null ? (
            <DialogFooter
              primaryLabel="Create key"
              primaryLoading={createKey.isPending}
              primaryDisabled={name.trim().length === 0}
              onCancel={closeAdd}
              onPrimary={() => void handleCreate()}
            />
          ) : (
            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button onClick={closeAdd}>Done</Button>
            </div>
          )
        }
      >
        {created === null ? (
          <div className="flex flex-col gap-4">
            <Field label="Name">
              <Input value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label="Scope">
              <Select aria-label="Scope" options={SCOPE_OPTIONS} value={scope} onValueChange={setScope} />
            </Field>
            <Field label="Expires">
              <Input
                type="date"
                value={expiresOn}
                onChange={(event) => setExpiresOn(event.target.value)}
              />
            </Field>
            {canPickPermissions ? (
              <div className="flex flex-col gap-3">
                <p className="text-small font-medium text-ink-soft">Permissions</p>
                {grantableGroups.map((group) => (
                  <div key={group.module} className="flex flex-col gap-2">
                    <p className="text-small uppercase tracking-wide text-muted">{group.module}</p>
                    {group.permissions.map((item) => (
                      <Checkbox
                        key={item.code}
                        label={`${item.description || item.code} · ${item.code}`}
                        checked={picked.has(item.code)}
                        onCheckedChange={(value) => togglePermission(item.code, value === true)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <Alert variant="info" title="No permission scoping">
                You need the view-roles permission to scope this key; it will be created with no
                permissions.
              </Alert>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Alert variant="warn" title="Copy this secret now">
              This is the only time the full key is shown. Store it somewhere safe.
            </Alert>
            <Field label="Secret">
              <div className="flex items-center gap-2">
                <Input readOnly value={created.secret} onFocus={(event) => event.currentTarget.select()} />
                <Button variant="secondary" onClick={() => void handleCopySecret(created.secret)}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </Field>
          </div>
        )}
      </SidePanel>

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

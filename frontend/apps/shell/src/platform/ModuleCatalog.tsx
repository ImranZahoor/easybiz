import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  DataGrid,
  PageHeader,
  SidePanel,
  StatusChip,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type ModuleCatalogOut } from '@easybiz/api-client'
import {
  moduleStateStatus,
  moduleVersion,
  useInvalidateModuleCatalog,
  useModuleCatalog,
  useSyncModules,
} from './modules'

interface ErrorToastState {
  title: string
  description?: string
}

/** Known catalog states render via StatusChip; an unrecognized one falls back to a muted raw-state badge rather than crash. */
function ModuleStateChip({ state }: { state: string }) {
  const status = moduleStateStatus(state)
  return status ? <StatusChip status={status} /> : <Badge>{state}</Badge>
}

/** Module detail: dependencies, pub/sub topics, permissions, and tenant counts — all from row data, no second fetch. */
function ModuleDetail({ module }: { module: ModuleCatalogOut }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <ModuleStateChip state={module.state} />
        <span className="font-mono text-small text-muted">
          code {moduleVersion(module.code_version)} · catalog {moduleVersion(module.catalog_version)}
        </span>
      </div>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Tenants</h3>
        <p className="text-body text-ink">
          {module.tenants_enabled} enabled · {module.tenants_disabled} disabled
        </p>
      </section>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Requires</h3>
        <p className="text-body text-ink">{module.requires.length > 0 ? module.requires.join(', ') : '—'}</p>
      </section>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Optional</h3>
        <p className="text-body text-ink">{module.optional.length > 0 ? module.optional.join(', ') : '—'}</p>
      </section>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Publishes</h3>
        <p className="text-body text-ink">{module.publishes.length > 0 ? module.publishes.join(', ') : '—'}</p>
      </section>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Subscribes</h3>
        <p className="text-body text-ink">{module.subscribes.length > 0 ? module.subscribes.join(', ') : '—'}</p>
      </section>

      <section className="flex flex-col gap-1">
        <h3 className="text-label font-bold uppercase text-muted">Permissions</h3>
        {module.permissions.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {module.permissions.map((permission) => (
              <li key={permission.code} className="flex flex-col">
                <span className="font-mono text-small text-ink">{permission.code}</span>
                {permission.description && (
                  <span className="text-small text-muted">{permission.description}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink">—</p>
        )}
      </section>
    </div>
  )
}

/**
 * Read-only platform module catalog: list with state chips, a Sync action, and a row-click
 * detail panel. The guarded upgrade-all action is added to this screen separately.
 */
export function ModuleCatalog() {
  const navigate = useNavigate()
  const { data, isLoading } = useModuleCatalog()
  const syncModules = useSyncModules()
  const invalidateModuleCatalog = useInvalidateModuleCatalog()

  const [detailModule, setDetailModule] = useState<ModuleCatalogOut | null>(null)
  const [errorToast, setErrorToast] = useState<ErrorToastState | null>(null)

  const rows = data ?? []
  const upgradePendingCount = rows.filter((module) => module.state === 'upgrade_pending').length

  /** A 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setErrorToast({ title, description })
  }

  async function handleSync() {
    try {
      await syncModules.mutateAsync()
      await invalidateModuleCatalog()
    } catch (error) {
      handleMutationError(error, "Couldn't sync module catalog")
    }
  }

  // Stable identity (helpers only, no captured state) — DataGrid keeps its column model warm.
  const columns = useMemo<DataGridColumn<ModuleCatalogOut>[]>(
    () => [
      {
        id: 'module',
        header: 'Module',
        filterValue: (module) => `${module.name} ${module.id}`,
        filter: 'text',
        cell: (module) => (
          <div className="flex flex-col">
            <span className="font-semibold text-ink">{module.name}</span>
            <span className="font-mono text-small text-muted">{module.id}</span>
          </div>
        ),
      },
      {
        id: 'codeVersion',
        header: 'Code version',
        mono: true,
        cell: (module) => moduleVersion(module.code_version),
      },
      {
        id: 'catalogVersion',
        header: 'Catalog version',
        mono: true,
        cell: (module) => moduleVersion(module.catalog_version),
      },
      {
        id: 'state',
        header: 'State',
        cell: (module) => <ModuleStateChip state={module.state} />,
      },
      {
        id: 'tenants',
        header: 'Tenants',
        align: 'right',
        cell: (module) => module.tenants_enabled,
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Module catalog" count={upgradePendingCount > 0 ? upgradePendingCount : undefined} />

      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(module) => module.id}
        loading={isLoading}
        searchPlaceholder="Filter by name or id"
        actions={
          <Button variant="secondary" loading={syncModules.isPending} onClick={() => void handleSync()}>
            Sync catalog
          </Button>
        }
        onRowClick={setDetailModule}
        emptyLabel="No modules"
      />

      <SidePanel
        open={detailModule !== null}
        onOpenChange={(open) => !open && setDetailModule(null)}
        title={detailModule?.name ?? ''}
        description={detailModule?.id}
      >
        {detailModule && <ModuleDetail module={detailModule} />}
      </SidePanel>

      <Toast
        open={errorToast !== null}
        onOpenChange={(open) => !open && setErrorToast(null)}
        variant="warn"
        title={errorToast?.title ?? ''}
        description={errorToast?.description}
      />
    </div>
  )
}

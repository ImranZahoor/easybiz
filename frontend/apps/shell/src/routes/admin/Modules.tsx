import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Input,
  PageHeader,
  SidePanel,
  Toast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type ModuleOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import {
  blockedReasonFor,
  moduleStatusLabel,
  useDisableModule,
  useEnableModule,
  useModules,
  useRemoveModuleData,
} from './moduleCatalog'

// `Badge` (the neutral count pill) is reused as the status indicator — its default
// surface-subtle/ink-soft look already matches "available"; a per-status className
// recolors the other two (accent for enabled, dashed/muted for disabled). The three
// module statuses aren't modelled by `StatusChip`, whose `Status` union is the
// timesheet entry lifecycle, so this stays a Badge override rather than a bespoke chip.
const STATUS_BADGE_CLASS: Record<string, string> = {
  enabled: 'border border-accent-line bg-accent-tint text-accent-ink',
  disabled: 'border border-dashed border-line-strong bg-transparent text-muted',
  available: '',
}

/**
 * Every installed module: status, Enable/Disable, and a destructive "Remove data"
 * (only offered once a module is DISABLED — `remove_module_data` requires that
 * server-side, see `easybiz/core/kernel/lifecycle.py`). `blocked_by` both disables
 * the relevant action and supplies the reason shown next to it, via
 * `blockedReasonFor`. All mutating actions are gated behind `core.module.manage`.
 */
export function Modules() {
  const navigate = useNavigate()
  const { data, isLoading, refetch } = useModules()
  const enableModule = useEnableModule()
  const disableModule = useDisableModule()
  const removeModuleData = useRemoveModuleData()

  const [pendingId, setPendingId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<ModuleOut | null>(null)
  const [errorToastTitle, setErrorToastTitle] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const modules = data ?? []

  /** 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    setErrorToastTitle(title)
  }

  async function handleEnable(moduleId: string) {
    setPendingId(moduleId)
    try {
      await enableModule.mutateAsync({ moduleId })
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't enable module")
    } finally {
      setPendingId(null)
    }
  }

  async function handleDisable(moduleId: string) {
    setPendingId(moduleId)
    try {
      await disableModule.mutateAsync({ moduleId })
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't disable module")
    } finally {
      setPendingId(null)
    }
  }

  async function handleConfirmRemoveData() {
    if (!removeTarget) return
    try {
      await removeModuleData.mutateAsync({ moduleId: removeTarget.id, params: { confirm: true } })
      setRemoveTarget(null)
      await refetch()
    } catch (error) {
      // Keep the confirm dialog open on failure so the user can retry.
      handleMutationError(error, "Couldn't remove module data")
    }
  }

  const columns = useMemo<DataGridColumn<ModuleOut>[]>(
    () => [
      {
        id: 'name',
        header: 'Module',
        sortable: true,
        sortValue: (module) => module.name,
        filterValue: (module) => module.name,
        cell: (module) => (
          <div className="flex flex-col">
            <span className="text-ink">{module.name}</span>
            <span className="text-small text-muted">v{module.version}</span>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (module) => module.status,
        cell: (module) => (
          <Badge className={STATUS_BADGE_CLASS[module.status] ?? ''}>{moduleStatusLabel(module.status)}</Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (module) => {
          const reason = blockedReasonFor(module)
          const busy = pendingId === module.id
          return (
            <Can permission="core.module.manage">
              <div className="flex items-center justify-end gap-2">
                {reason && <span className="text-small text-muted">{reason}</span>}
                {module.status === 'disabled' && (
                  <Button variant="secondary" size="sm" onClick={() => setRemoveTarget(module)}>
                    Remove data
                  </Button>
                )}
                {module.status === 'enabled' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={busy}
                    disabled={Boolean(reason)}
                    onClick={() => handleDisable(module.id)}
                  >
                    Disable
                  </Button>
                ) : (
                  <Button size="sm" loading={busy} disabled={Boolean(reason)} onClick={() => handleEnable(module.id)}>
                    Enable
                  </Button>
                )}
              </div>
            </Can>
          )
        },
      },
    ],
    [pendingId],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'Modules']} title="Modules" />

      <div className="flex justify-end">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter by module"
          aria-label="Filter modules"
          className="max-w-xs"
        />
      </div>

      <DataGrid
        columns={columns}
        rows={modules}
        rowKey={(module) => module.id}
        loading={isLoading}
        globalFilter={filter}
        emptyLabel="No modules installed"
      />

      <SidePanel
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={removeTarget ? `Remove ${removeTarget.name} data` : 'Remove data'}
        description="This permanently deletes the module's data for this tenant. This can't be undone."
        onConfirm={() => void handleConfirmRemoveData()}
        footer={
          <DialogFooter
            primaryLabel="Remove data"
            primaryVariant="danger"
            onCancel={() => setRemoveTarget(null)}
            onPrimary={() => void handleConfirmRemoveData()}
            primaryLoading={removeModuleData.isPending}
          />
        }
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

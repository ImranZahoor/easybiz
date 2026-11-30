import { useState } from 'react'
import { Button, DataTable, Dialog, DialogFooter, PageHeader, type DataTableColumn } from '@easybiz/ui'
import type { ModuleOut } from '@easybiz/api-client'
import { Can } from '../../auth/Can'
import {
  blockedReasonFor,
  moduleStatusLabel,
  useDisableModule,
  useEnableModule,
  useModules,
  useRemoveModuleData,
} from './moduleCatalog'

// Mirrors `StatusChip`'s visual language (pill + the same semantic tokens) for the
// three module statuses (`enabled`/`disabled`/`available`) that `StatusChip` itself
// doesn't model — that component's `Status` union is specifically the timesheet
// entry lifecycle, not module lifecycle.
const STATUS_CHIP_STYLES: Record<string, string> = {
  enabled: 'border border-accent-line bg-accent-tint text-accent-ink',
  disabled: 'border border-dashed border-line-strong text-muted',
  available: 'border border-line bg-surface-subtle text-ink-soft',
}

function ModuleStatusChip({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-small font-medium ${
        STATUS_CHIP_STYLES[status] ?? STATUS_CHIP_STYLES.available
      }`}
    >
      {moduleStatusLabel(status)}
    </span>
  )
}

/**
 * Every installed module: status, Enable/Disable, and a destructive "Remove data"
 * (only offered once a module is DISABLED — `remove_module_data` requires that
 * server-side, see `easybiz/core/kernel/lifecycle.py`). `blocked_by` both disables
 * the relevant action and supplies the reason shown next to it, via
 * `blockedReasonFor`. All mutating actions are gated behind `core.module.manage`.
 */
export function Modules() {
  const { data, isLoading, refetch } = useModules()
  const enableModule = useEnableModule()
  const disableModule = useDisableModule()
  const removeModuleData = useRemoveModuleData()

  const [pendingId, setPendingId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<ModuleOut | null>(null)

  const modules = data ?? []

  async function handleEnable(moduleId: string) {
    setPendingId(moduleId)
    try {
      await enableModule.mutateAsync({ moduleId })
      await refetch()
    } finally {
      setPendingId(null)
    }
  }

  async function handleDisable(moduleId: string) {
    setPendingId(moduleId)
    try {
      await disableModule.mutateAsync({ moduleId })
      await refetch()
    } finally {
      setPendingId(null)
    }
  }

  async function handleConfirmRemoveData() {
    if (!removeTarget) return
    await removeModuleData.mutateAsync({ moduleId: removeTarget.id, params: { confirm: true } })
    setRemoveTarget(null)
    await refetch()
  }

  const columns: DataTableColumn<ModuleOut>[] = [
    {
      key: 'name',
      header: 'Module',
      render: (module) => (
        <div className="flex flex-col">
          <span className="text-ink">{module.name}</span>
          <span className="text-small text-muted">v{module.version}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (module) => <ModuleStatusChip status={module.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (module) => {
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
  ]

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'Modules']} title="Modules" />

      <DataTable
        columns={columns}
        rows={modules}
        rowKey={(module) => module.id}
        loading={isLoading}
        emptyLabel="No modules installed"
      />

      <Dialog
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
    </div>
  )
}

import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, Dialog, DialogFooter, Field, Input, PageHeader, Spinner, StatusChip } from '@easybiz/ui'
import { formatPlatformDate, tenantIsActive, useRenameTenant, useResumeTenant, useSuspendTenant, useTenant } from './tenants'

/**
 * Tenant detail header: breadcrumb, name + status chip, "{slug} · created {date}"
 * subline, and the Rename / Suspend-Resume actions. An unknown slug makes
 * `useTenant` throw (the shared queryClient's `throwOnError`), which the route's
 * `PlatformErrorBoundary` renders. Domains, modules, and delete land in later tasks.
 */
export function TenantDetail() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { data: tenant, isLoading, refetch } = useTenant(slug)
  const renameTenant = useRenameTenant()
  const suspendTenant = useSuspendTenant()
  const resumeTenant = useResumeTenant()

  const [renameOpen, setRenameOpen] = useState(false)
  const [name, setName] = useState('')

  if (isLoading || !tenant) {
    return (
      <div className="flex items-center justify-center p-12">
        <Spinner size="lg" label="Loading tenant" />
      </div>
    )
  }

  const active = tenantIsActive(tenant)
  const tenantName = tenant.name

  function openRename() {
    setName(tenantName)
    setRenameOpen(true)
  }

  async function submitRename() {
    try {
      await renameTenant.mutateAsync({ slug, data: { name } })
      await refetch()
      setRenameOpen(false)
    } catch {
      // Dialog stays open on failure — inline field errors land in a later task.
    }
  }

  async function toggleSuspend() {
    try {
      if (active) {
        await suspendTenant.mutateAsync({ slug })
      } else {
        await resumeTenant.mutateAsync({ slug })
      }
      await refetch()
    } catch {
      // Error surfacing (toast) lands in a later task.
    }
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={['Tenants', slug]}
        title={tenant.name}
        actions={
          <>
            <Button variant="secondary" onClick={openRename}>
              Rename
            </Button>
            <Button
              variant="secondary"
              loading={suspendTenant.isPending || resumeTenant.isPending}
              onClick={() => void toggleSuspend()}
            >
              {active ? 'Suspend' : 'Resume'}
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-3">
        <StatusChip status={active ? 'active' : 'suspended'} />
        <span className="text-small text-muted">
          {slug} · created {formatPlatformDate(tenant.created_at)}
        </span>
      </div>

      <Dialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Rename tenant"
        onConfirm={() => void submitRename()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setRenameOpen(false)}
            onPrimary={() => void submitRename()}
            primaryLoading={renameTenant.isPending}
          />
        }
      >
        <Field label="Name">
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
      </Dialog>
    </div>
  )
}

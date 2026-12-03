import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DialogFooter,
  Field,
  Input,
  PageHeader,
  SidePanel,
  Spinner,
  StatusChip,
  Toast,
} from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import {
  formatPlatformDate,
  moduleStatusLabel,
  tenantIsActive,
  useAddDomain,
  useDeleteTenant,
  useDisableModule,
  useEnableModule,
  useInvalidateTenantsList,
  useRemoveDomain,
  useRemoveModuleData,
  useRenameTenant,
  useResumeTenant,
  useSuspendTenant,
  useTenant,
} from './tenants'

/** Badge coloring per `TenantModuleOut.status` — mirrors `apps/shell/src/routes/admin/Modules.tsx`. */
const MODULE_STATUS_BADGE_CLASS: Record<string, string> = {
  enabled: 'border border-accent-line bg-accent-tint text-accent-ink',
  disabled: 'border border-dashed border-line-strong bg-transparent text-muted',
  available: '',
}

interface ErrorToastState {
  title: string
  description?: string
}

/** Tenant detail: header, Domains/Modules sections, and typed-confirm remove-data + delete-tenant flows. */
export function TenantDetail() {
  const { slug = '' } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const { data: tenant, isLoading, refetch } = useTenant(slug)
  const renameTenant = useRenameTenant()
  const suspendTenant = useSuspendTenant()
  const resumeTenant = useResumeTenant()
  const addDomain = useAddDomain()
  const removeDomain = useRemoveDomain()
  const enableModule = useEnableModule()
  const disableModule = useDisableModule()
  const deleteTenant = useDeleteTenant()
  const removeModuleData = useRemoveModuleData()
  const invalidateTenantsList = useInvalidateTenantsList()

  const [renameOpen, setRenameOpen] = useState(false)
  const [name, setName] = useState('')

  const [addDomainOpen, setAddDomainOpen] = useState(false)
  const [domainValue, setDomainValue] = useState('')
  const [domainPrimary, setDomainPrimary] = useState(false)
  const [removingDomain, setRemovingDomain] = useState<string | null>(null)

  const [pendingModuleId, setPendingModuleId] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmValue, setDeleteConfirmValue] = useState('')

  const [removeDataTarget, setRemoveDataTarget] = useState<string | null>(null)
  const [removeDataConfirmValue, setRemoveDataConfirmValue] = useState('')

  const [errorToast, setErrorToast] = useState<ErrorToastState | null>(null)

  if (isLoading || !tenant) {
    return (
      <div className="flex items-center justify-center p-12">
        <Spinner size="lg" label="Loading tenant" />
      </div>
    )
  }

  const active = tenantIsActive(tenant)
  const tenantName = tenant.name

  /** A 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setErrorToast({ title, description })
  }

  function openRename() {
    setName(tenantName)
    setRenameOpen(true)
  }

  async function submitRename() {
    try {
      await renameTenant.mutateAsync({ slug, data: { name } })
      await refetch()
      setRenameOpen(false)
    } catch (error) {
      // Dialog stays open on failure so the user can retry.
      handleMutationError(error, "Couldn't rename tenant")
    }
  }

  async function toggleSuspend() {
    try {
      if (active) {
        await suspendTenant.mutateAsync({ slug })
      } else {
        await resumeTenant.mutateAsync({ slug })
      }
      // is_active drives the Tenants list/counts — invalidate so they aren't left stale.
      await invalidateTenantsList()
      await refetch()
    } catch (error) {
      handleMutationError(error, active ? "Couldn't suspend tenant" : "Couldn't resume tenant")
    }
  }

  function openAddDomain() {
    setDomainValue('')
    setDomainPrimary(false)
    setAddDomainOpen(true)
  }

  async function submitAddDomain() {
    try {
      await addDomain.mutateAsync({ slug, data: { domain: domainValue, is_primary: domainPrimary || undefined } })
      await refetch()
      setAddDomainOpen(false)
    } catch (error) {
      // Dialog stays open on failure so the user can retry.
      handleMutationError(error, "Couldn't add domain")
    }
  }

  async function handleRemoveDomain(domain: string) {
    setRemovingDomain(domain)
    try {
      await removeDomain.mutateAsync({ slug, domain })
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't remove domain")
    } finally {
      setRemovingDomain(null)
    }
  }

  async function handleEnableModule(moduleId: string) {
    setPendingModuleId(moduleId)
    try {
      await enableModule.mutateAsync({ slug, moduleId })
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't enable module")
    } finally {
      setPendingModuleId(null)
    }
  }

  async function handleDisableModule(moduleId: string) {
    setPendingModuleId(moduleId)
    try {
      await disableModule.mutateAsync({ slug, moduleId })
      await refetch()
    } catch (error) {
      // The row stays — a 409 (another enabled module depends on it) is expected,
      // not an error state to hide the module for.
      handleMutationError(error, "Couldn't disable module")
    } finally {
      setPendingModuleId(null)
    }
  }

  function openDelete() {
    setDeleteConfirmValue('')
    setDeleteOpen(true)
  }

  async function confirmDelete() {
    // Hard gate: the mutation never fires unless the typed value matches the slug, regardless
    // of how confirm was triggered (button click, ⌘/Ctrl+Enter). The button disable is UX only.
    if (deleteConfirmValue !== slug) return
    try {
      await deleteTenant.mutateAsync({ slug, params: { confirm_slug: slug } })
      await invalidateTenantsList()
      navigate('/tenants')
    } catch (error) {
      // Panel stays open — a 409 (still active) means the server disagreed with the client's gate.
      handleMutationError(error, "Couldn't delete tenant")
    }
  }

  function openRemoveData(moduleId: string) {
    setRemoveDataConfirmValue('')
    setRemoveDataTarget(moduleId)
  }

  async function confirmRemoveData() {
    // Hard gate (see confirmDelete): require the typed value to match the module name exactly.
    if (!removeDataTarget || removeDataConfirmValue !== removeDataTarget) return
    try {
      await removeModuleData.mutateAsync({ slug, moduleId: removeDataTarget, params: { confirm: true } })
      setRemoveDataTarget(null)
      await refetch()
    } catch (error) {
      // Panel stays open so the user can retry.
      handleMutationError(error, "Couldn't remove module data")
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

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-panel-title font-bold text-ink">Domains</h2>
          <Button variant="secondary" size="sm" onClick={openAddDomain}>
            Add domain
          </Button>
        </div>
        <ul className="flex flex-col gap-2">
          {tenant.domains.map((domain) => (
            <li
              key={domain.domain}
              className="flex items-center justify-between gap-3 rounded-md border border-line p-3"
            >
              <div className="flex items-center gap-2">
                <span className="text-body text-ink">{domain.domain}</span>
                {domain.is_primary && <StatusChip status="primary" />}
              </div>
              {domain.is_primary ? (
                <span className="text-small text-muted">Can't be removed</span>
              ) : (
                <Button
                  variant="danger-link"
                  size="sm"
                  loading={removingDomain === domain.domain}
                  onClick={() => void handleRemoveDomain(domain.domain)}
                >
                  Remove…
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-panel-title font-bold text-ink">Modules</h2>
        <ul className="flex flex-col gap-2">
          {tenant.modules.map((module) => (
            <li
              key={module.module}
              className="flex items-center justify-between gap-3 rounded-md border border-line p-3"
            >
              <div className="flex items-center gap-3">
                <span className="text-body text-ink">{module.module}</span>
                {module.installed_version && (
                  <span className="font-mono text-small text-muted">v{module.installed_version}</span>
                )}
                <Badge className={MODULE_STATUS_BADGE_CLASS[module.status] ?? ''}>
                  {moduleStatusLabel(module.status)}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                {module.status === 'disabled' && (
                  <Button variant="danger-link" size="sm" onClick={() => openRemoveData(module.module)}>
                    Remove data…
                  </Button>
                )}
                {module.status === 'enabled' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={pendingModuleId === module.module}
                    onClick={() => void handleDisableModule(module.module)}
                  >
                    Disable
                  </Button>
                ) : (
                  <Button
                    variant="accent-outline"
                    size="sm"
                    loading={pendingModuleId === module.module}
                    onClick={() => void handleEnableModule(module.module)}
                  >
                    Enable
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Alert variant="warn" title="Delete tenant">
        <div className="flex flex-col gap-3">
          <p>Removes the tenant, its users and all data.</p>
          <div className="flex items-center gap-3">
            <Button variant="danger-link" disabled={active} onClick={openDelete}>
              Delete tenant…
            </Button>
            {active && <span className="text-small">Suspend the tenant first</span>}
          </div>
        </div>
      </Alert>

      <SidePanel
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
      </SidePanel>

      <SidePanel
        open={addDomainOpen}
        onOpenChange={setAddDomainOpen}
        title="Add domain"
        onConfirm={() => void submitAddDomain()}
        footer={
          <DialogFooter
            primaryLabel="Add"
            onCancel={() => setAddDomainOpen(false)}
            onPrimary={() => void submitAddDomain()}
            primaryLoading={addDomain.isPending}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Domain">
            <Input
              value={domainValue}
              onChange={(event) => setDomainValue(event.target.value)}
              placeholder="tenant.example.com"
            />
          </Field>
          <Checkbox
            label="Set as primary"
            checked={domainPrimary}
            onCheckedChange={(checked) => setDomainPrimary(checked === true)}
          />
        </div>
      </SidePanel>

      <SidePanel
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${slug}`}
        onConfirm={deleteConfirmValue === slug ? () => void confirmDelete() : undefined}
        footer={
          <DialogFooter
            primaryLabel="Delete tenant"
            primaryVariant="danger"
            primaryDisabled={deleteConfirmValue !== slug}
            primaryLoading={deleteTenant.isPending}
            onCancel={() => setDeleteOpen(false)}
            onPrimary={() => void confirmDelete()}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Alert variant="warn" title="This can't be undone">
            {tenant.member_count} users, {tenant.modules.length} modules and {tenant.domains.length} domains are
            deleted.
          </Alert>
          <Field label={`Type ${slug} to confirm`}>
            <Input value={deleteConfirmValue} onChange={(event) => setDeleteConfirmValue(event.target.value)} />
          </Field>
        </div>
      </SidePanel>

      <SidePanel
        open={removeDataTarget !== null}
        onOpenChange={(open) => !open && setRemoveDataTarget(null)}
        title={removeDataTarget ? `Remove ${removeDataTarget} data` : 'Remove data'}
        onConfirm={removeDataConfirmValue === removeDataTarget ? () => void confirmRemoveData() : undefined}
        footer={
          <DialogFooter
            primaryLabel="Remove data"
            primaryVariant="danger"
            primaryDisabled={removeDataConfirmValue !== removeDataTarget}
            primaryLoading={removeModuleData.isPending}
            onCancel={() => setRemoveDataTarget(null)}
            onPrimary={() => void confirmRemoveData()}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Alert variant="warn" title="This can't be undone">
            This permanently deletes {removeDataTarget}'s data for this tenant.
          </Alert>
          <Field label={`Type ${removeDataTarget ?? ''} to confirm`}>
            <Input
              value={removeDataConfirmValue}
              onChange={(event) => setRemoveDataConfirmValue(event.target.value)}
            />
          </Field>
        </div>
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

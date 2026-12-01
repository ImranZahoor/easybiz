import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogFooter,
  Field,
  Input,
  PageHeader,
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
  useDisableModule,
  useEnableModule,
  useRemoveDomain,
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

/**
 * Tenant detail: breadcrumb, name + status chip, "{slug} · created {date}" subline,
 * Rename / Suspend-Resume actions, plus Domains and Modules sections. An unknown
 * slug makes `useTenant` throw (the shared queryClient's `throwOnError`), which the
 * route's `PlatformErrorBoundary` renders. Delete lands in a later task.
 *
 * Every mutation on this screen funnels through `handleMutationError`: a 401 routes
 * to login (the platform `ErrorBoundary` only catches *thrown* 401s, not ones caught
 * here by a mutation's own try/catch), anything else surfaces a toast carrying the
 * backend's error-envelope `detail` — e.g. disabling a module another enabled module
 * depends on. The row/list is never optimistically mutated, so a failure leaves the
 * data exactly as the server last reported it.
 */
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

  const [renameOpen, setRenameOpen] = useState(false)
  const [name, setName] = useState('')

  const [addDomainOpen, setAddDomainOpen] = useState(false)
  const [domainValue, setDomainValue] = useState('')
  const [domainPrimary, setDomainPrimary] = useState(false)
  const [removingDomain, setRemovingDomain] = useState<string | null>(null)

  const [pendingModuleId, setPendingModuleId] = useState<string | null>(null)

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
                  variant="secondary"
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
              {module.status === 'enabled' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={pendingModuleId === module.module}
                  onClick={() => void handleDisableModule(module.module)}
                >
                  Disable
                </Button>
              ) : (
                <Button
                  size="sm"
                  loading={pendingModuleId === module.module}
                  onClick={() => void handleEnableModule(module.module)}
                >
                  Enable
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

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

      <Dialog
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
      </Dialog>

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

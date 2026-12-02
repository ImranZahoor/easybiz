import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCorePlatformApiTenantsListTenantsQueryKey,
  getEasybizCorePlatformApiTenantsOverviewQueryKey,
  useEasybizCorePlatformApiModulesDisableTenantModule,
  useEasybizCorePlatformApiModulesEnableTenantModule,
  useEasybizCorePlatformApiModulesListModules,
  useEasybizCorePlatformApiModulesRemoveTenantModuleData,
  useEasybizCorePlatformApiTenantsAddTenantDomain,
  useEasybizCorePlatformApiTenantsCreateTenant,
  useEasybizCorePlatformApiTenantsDeleteTenant,
  useEasybizCorePlatformApiTenantsGetTenant,
  useEasybizCorePlatformApiTenantsListTenants,
  useEasybizCorePlatformApiTenantsOverview,
  useEasybizCorePlatformApiTenantsRemoveTenantDomain,
  useEasybizCorePlatformApiTenantsRenameTenant,
  useEasybizCorePlatformApiTenantsResumeTenant,
  useEasybizCorePlatformApiTenantsSuspendTenant,
  type TenantOut,
} from '@easybiz/api-client'

/** Slug rule: lowercase, starts with a letter, 2-31 chars, letters/digits/dashes. */
const SLUG_PATTERN = /^[a-z][a-z0-9-]{1,30}$/

/** All tenants (the platform tenant excluded) — `GET /api/platform/tenants`. */
export function useTenants() {
  return useEasybizCorePlatformApiTenantsListTenants()
}

/** Headline tenant counts for the Tenants tabs — `GET /api/platform/overview`. */
export function useTenantOverview() {
  return useEasybizCorePlatformApiTenantsOverview()
}

/** A single tenant by slug — `GET /api/platform/tenants/{slug}`. */
export function useTenant(slug: string) {
  return useEasybizCorePlatformApiTenantsGetTenant(slug)
}

/** Renames a tenant — `PATCH /api/platform/tenants/{slug}`. */
export function useRenameTenant() {
  return useEasybizCorePlatformApiTenantsRenameTenant()
}

/** Suspends a tenant — `POST /api/platform/tenants/{slug}/suspend`. */
export function useSuspendTenant() {
  return useEasybizCorePlatformApiTenantsSuspendTenant()
}

/** Resumes a suspended tenant — `POST /api/platform/tenants/{slug}/resume`. */
export function useResumeTenant() {
  return useEasybizCorePlatformApiTenantsResumeTenant()
}

/** Attaches a domain to a tenant — `POST /api/platform/tenants/{slug}/domains`. 409 on a duplicate. */
export function useAddDomain() {
  return useEasybizCorePlatformApiTenantsAddTenantDomain()
}

/** Detaches a domain — `DELETE /api/platform/tenants/{slug}/domains/{domain}`. 409 if it's the last. */
export function useRemoveDomain() {
  return useEasybizCorePlatformApiTenantsRemoveTenantDomain()
}

/** Enables a module for a tenant — `POST /api/platform/tenants/{slug}/modules/{moduleId}/enable`. */
export function useEnableModule() {
  return useEasybizCorePlatformApiModulesEnableTenantModule()
}

/** Disables a module for a tenant — `POST /api/platform/tenants/{slug}/modules/{moduleId}/disable`. 409 if another enabled module depends on it. */
export function useDisableModule() {
  return useEasybizCorePlatformApiModulesDisableTenantModule()
}

/** Drops a disabled module's data for a tenant — `DELETE .../modules/{moduleId}/data`. Requires `confirm: true`. */
export function useRemoveModuleData() {
  return useEasybizCorePlatformApiModulesRemoveTenantModuleData()
}

/** Deletes a suspended tenant — `DELETE /api/platform/tenants/{slug}`. Requires `confirm_slug === slug`; 409 if still active. */
export function useDeleteTenant() {
  return useEasybizCorePlatformApiTenantsDeleteTenant()
}

/** Creates a tenant — `POST /api/platform/tenants`. */
export function useCreateTenant() {
  return useEasybizCorePlatformApiTenantsCreateTenant()
}

/** The installable module catalog — `GET /api/platform/modules`. Returns `ModuleCatalogOut[]`. */
export function useModuleCatalog() {
  return useEasybizCorePlatformApiModulesListModules()
}

/** Validation message when `slug` fails the subdomain-safe format rule; undefined when valid. */
export function slugError(slug: string): string | undefined {
  return SLUG_PATTERN.test(slug)
    ? undefined
    : 'Use lowercase letters, numbers and dashes, starting with a letter (2-31 characters).'
}

/** Invalidates the tenants list query — call after a mutation (e.g. delete) that changes it. */
export function useInvalidateTenantsList() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({
      queryKey: getEasybizCorePlatformApiTenantsListTenantsQueryKey(),
    })
}

/** Invalidates the tenant overview query — call after a mutation that changes tenant counts. */
export function useInvalidateTenantOverview() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: getEasybizCorePlatformApiTenantsOverviewQueryKey() })
}

const MODULE_STATUS_LABELS: Record<string, string> = {
  enabled: 'Enabled',
  disabled: 'Disabled',
  available: 'Available',
}

/** Falls back to the raw status string for any value the backend might add later. */
export function moduleStatusLabel(status: string): string {
  return MODULE_STATUS_LABELS[status] ?? status
}

/** The tenant's primary domain, falling back to its first domain, then `'—'`. */
export function primaryDomain(tenant: TenantOut): string {
  return (
    tenant.domains.find((domain) => domain.is_primary)?.domain ?? tenant.domains[0]?.domain ?? '—'
  )
}

export function tenantIsActive(tenant: TenantOut): boolean {
  return tenant.is_active
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-09-02T00:00:00Z"` -> `"02 Sep 2026"` (platform list date convention). */
export function formatPlatformDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

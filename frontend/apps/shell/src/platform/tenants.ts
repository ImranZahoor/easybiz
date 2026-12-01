import {
  useEasybizCorePlatformApiTenantsGetTenant,
  useEasybizCorePlatformApiTenantsListTenants,
  useEasybizCorePlatformApiTenantsOverview,
  useEasybizCorePlatformApiTenantsRenameTenant,
  useEasybizCorePlatformApiTenantsResumeTenant,
  useEasybizCorePlatformApiTenantsSuspendTenant,
  type TenantOut,
} from '@easybiz/api-client'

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

/** The tenant's primary domain, falling back to its first domain, then `'—'`. */
export function primaryDomain(tenant: TenantOut): string {
  return tenant.domains.find((domain) => domain.is_primary)?.domain ?? tenant.domains[0]?.domain ?? '—'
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

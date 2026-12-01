import {
  useEasybizCorePlatformApiTenantsListTenants,
  useEasybizCorePlatformApiTenantsOverview,
  type TenantOut,
} from '@easybiz/api-client'

/** All tenants (the platform tenant excluded). */
export function useTenants() {
  return useEasybizCorePlatformApiTenantsListTenants()
}

/** Platform-wide counts (tenants by status, admins, installed modules). */
export function useTenantOverview() {
  return useEasybizCorePlatformApiTenantsOverview()
}

/** The `is_primary` domain's `domain`; falls back to the first domain; `'—'` when empty. */
export function primaryDomain(tenant: TenantOut): string {
  const primary = tenant.domains.find((d) => d.is_primary)
  return primary?.domain ?? tenant.domains[0]?.domain ?? '—'
}

export function tenantIsActive(tenant: TenantOut): boolean {
  return tenant.is_active
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * An ISO-8601 datetime -> `"02 Sep 2026"` (zero-padded day + short month + year;
 * see `routes/timesheets/entries.ts`'s `formatWorkDate` for the house convention).
 * Falls back to the raw string if unparseable.
 */
export function formatPlatformDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getDate()).padStart(2, '0')
  return `${day} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** Case-insensitive substring match on name, slug, or any domain; empty/whitespace query returns all. */
export function filterTenants(items: TenantOut[], query: string): TenantOut[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter(
    (t) =>
      t.name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      t.domains.some((d) => d.domain.toLowerCase().includes(q)),
  )
}

import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCorePlatformApiModulesListModulesQueryKey,
  useEasybizCorePlatformApiModulesListModules,
  useEasybizCorePlatformApiModulesSyncModules,
  useEasybizCorePlatformApiModulesUpgradeModules,
} from '@easybiz/api-client'
import type { Status } from '@easybiz/ui'

/** The installable module catalog — `GET /api/platform/modules`. Returns `ModuleCatalogOut[]`. */
export function useModuleCatalog() {
  return useEasybizCorePlatformApiModulesListModules()
}

/** Re-reads manifests from disk and refreshes the catalog — `POST /api/platform/modules/sync`. Safe: no tenant migrations. */
export function useSyncModules() {
  return useEasybizCorePlatformApiModulesSyncModules()
}

/** Applies every pending upgrade across tenants — `POST /api/platform/modules/upgrade`. Guarded action, wired up in Task 2. */
export function useUpgradeModules() {
  return useEasybizCorePlatformApiModulesUpgradeModules()
}

/** Invalidates the module catalog query — call after Sync/Upgrade. */
export function useInvalidateModuleCatalog() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: getEasybizCorePlatformApiModulesListModulesQueryKey() })
}

/** `ModuleCatalogOut.code_version`/`catalog_version` display — "—" for null/undefined/empty. */
export function moduleVersion(version: string | null | undefined): string {
  return version && version.length > 0 ? version : '—'
}

/**
 * Narrows `ModuleCatalogOut.state` to a known StatusChip status, or `undefined` for anything
 * else — the screen falls back to a plain muted chip for an unrecognized state rather than crash.
 */
export function moduleStateStatus(state: string): Status | undefined {
  switch (state) {
    case 'installed':
    case 'upgrade_pending':
    case 'not_installed':
    case 'missing_code':
      return state
    default:
      return undefined
  }
}

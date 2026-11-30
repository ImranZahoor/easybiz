import {
  useEasybizCoreApiCoreRoutesDisable,
  useEasybizCoreApiCoreRoutesEnable,
  useEasybizCoreApiCoreRoutesListModules,
  useEasybizCoreApiCoreRoutesRemoveData,
  type ModuleOut,
} from '@easybiz/api-client'

/** Every installed module with its per-tenant status and dependency blockers. */
export function useModules() {
  return useEasybizCoreApiCoreRoutesListModules()
}

export function useEnableModule() {
  return useEasybizCoreApiCoreRoutesEnable()
}

export function useDisableModule() {
  return useEasybizCoreApiCoreRoutesDisable()
}

/** `remove_data` only succeeds while the module is DISABLED — see `Modules`'s action gating. */
export function useRemoveModuleData() {
  return useEasybizCoreApiCoreRoutesRemoveData()
}

const STATUS_LABELS: Record<string, string> = {
  enabled: 'Enabled',
  disabled: 'Disabled',
  available: 'Available',
}

/** Falls back to the raw status string for any value the backend might add later. */
export function moduleStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status
}

/**
 * The reason an Enable/Disable action is unavailable, derived from `blocked_by`
 * (see `easybiz/core/api/core_routes.py::_module_view`):
 * - When `status === 'enabled'`, `blocked_by` holds other *enabled* modules that
 *   depend on this one — Disable is blocked, e.g. "payroll depends on this".
 * - Otherwise (disabled/available), `blocked_by` holds this module's own
 *   *unmet* requirements — Enable is blocked, e.g. "needs timesheets".
 * Returns `undefined` (nothing to show, action stays enabled) when `blocked_by` is empty.
 */
export function blockedReasonFor(module: ModuleOut): string | undefined {
  if (module.blocked_by.length === 0) return undefined
  const list = module.blocked_by.join(', ')
  if (module.status === 'enabled') {
    const verb = module.blocked_by.length > 1 ? 'depend' : 'depends'
    return `${list} ${verb} on this`
  }
  return `needs ${list}`
}

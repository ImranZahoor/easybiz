// Named `policyAdmin.ts` rather than `policies.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `policies.ts` and the `Policies.tsx` route component
// would collide as the same module path (see `roleAdmin.ts`/`Roles.tsx` for the same fix).
import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCoreApiCoreRoutesListPoliciesQueryKey,
  useEasybizCoreApiCoreRoutesCreatePolicy,
  useEasybizCoreApiCoreRoutesDeletePolicy,
  useEasybizCoreApiCoreRoutesEvaluatePolicy,
  useEasybizCoreApiCoreRoutesGetPolicy,
  useEasybizCoreApiCoreRoutesListPermissions,
  useEasybizCoreApiCoreRoutesListPolicies,
  useEasybizCoreApiCoreRoutesUpdatePolicy,
  type PermissionGroupOut,
  type PolicyOut,
} from '@easybiz/api-client'

/** The permission catalog — `GET /permissions` (needs `core.role.read`). Gated by `enabled`. */
export function usePermissionCatalog(enabled: boolean) {
  return useEasybizCoreApiCoreRoutesListPermissions({ query: { enabled } })
}

/** The sentinel value a Select uses for its "nothing picked yet" row (never a real permission). */
export const PERMISSION_PLACEHOLDER = '__none__'

/** Select options for a policy's governed permission: each module's `.*` group, then its exact codes. */
export function permissionOptions(catalog: PermissionGroupOut[]): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [
    { value: PERMISSION_PLACEHOLDER, label: 'Select a permission…' },
  ]
  for (const group of catalog) {
    options.push({ value: `${group.module}.*`, label: `All ${group.module} (${group.module}.*)` })
    for (const item of group.permissions) {
      options.push({ value: item.code, label: item.description ? `${item.description} · ${item.code}` : item.code })
    }
  }
  return options
}

/** Every ABAC policy for this tenant, highest priority first — `GET /policies`. */
export function usePolicies() {
  return useEasybizCoreApiCoreRoutesListPolicies()
}

/** One policy by id — `GET /policies/{id}`. `null` disables the fetch. */
export function usePolicy(policyId: string | null) {
  return useEasybizCoreApiCoreRoutesGetPolicy(policyId ?? '', { query: { enabled: policyId !== null } })
}

/** Creates a policy — always active on create, the backend ignores `is_active` — `POST /policies`. */
export function useCreatePolicy() {
  return useEasybizCoreApiCoreRoutesCreatePolicy()
}

/** Patches only the given fields — `PATCH /policies/{id}`. */
export function useUpdatePolicy() {
  return useEasybizCoreApiCoreRoutesUpdatePolicy()
}

/** Deletes a policy — `DELETE /policies/{id}`. */
export function useDeletePolicy() {
  return useEasybizCoreApiCoreRoutesDeletePolicy()
}

/** Dry-runs the ABAC layer against a sample subject/resource/context — `POST /policies/evaluate`. */
export function useEvaluatePolicy() {
  return useEasybizCoreApiCoreRoutesEvaluatePolicy()
}

/** Invalidates the policy list — call after create/update/delete. */
export function useInvalidatePolicies() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: getEasybizCoreApiCoreRoutesListPoliciesQueryKey() })
}

// --- Pure helpers (no React — unit-tested directly in policyAdmin.test.ts) -----------------------

export type EffectTone = 'warn' | 'neutral'

/** `"allow_if"` -> `"Allow"`, `"deny_if"` -> `"Deny"` — display text for the raw effect value. */
export function effectLabel(effect: string): string {
  return effect === 'deny_if' ? 'Deny' : 'Allow'
}

/** A deny rule reads as a warning (it blocks access); an allow rule is neutral. */
export function effectTone(effect: string): EffectTone {
  return effect === 'deny_if' ? 'warn' : 'neutral'
}

/** The list row / panel title: the description if set, else the raw permission code. */
export function policyName(policy: Pick<PolicyOut, 'description' | 'permission'>): string {
  return policy.description || policy.permission
}

// Named `policyAdmin.ts` rather than `policies.ts` — this codebase's build runs on a case-insensitive
// filesystem, where `policies.ts` would collide with `Policies.tsx`'s module path (see `employeeAdmin.ts`).
import {
  useEasybizModulesHrApiCreatePolicy,
  useEasybizModulesHrApiListEmployees,
  useEasybizModulesHrApiListPolicies,
  useEasybizModulesHrApiListPolicyAcks,
  useEasybizModulesHrApiUpdatePolicy,
} from '@easybiz/api-client'

/** Every policy — `GET /hr/policies`. Readable by any member; this admin screen is menu-gated on manage. */
export function usePolicies() {
  return useEasybizModulesHrApiListPolicies()
}

/** Creates a policy — `POST /hr/policies`. Requires `hr.settings.manage`. 409 on a duplicate `code`. */
export function useCreatePolicy() {
  return useEasybizModulesHrApiCreatePolicy()
}

/** Edits a policy (name, version, body, active) — `PATCH /hr/policies/{id}`. Requires `hr.settings.manage`. */
export function useUpdatePolicy() {
  return useEasybizModulesHrApiUpdatePolicy()
}

/**
 * A policy's acknowledgements — `GET /hr/policies/{id}/acks`. Requires `hr.employee.read`; pass
 * `enabled: false` when the caller lacks it (or no policy is open) so the panel doesn't 403/overfetch.
 */
export function usePolicyAcks(policyId: string, enabled: boolean) {
  return useEasybizModulesHrApiListPolicyAcks(policyId, { query: { enabled: enabled && policyId !== '' } })
}

/** Every employee — the acknowledgement target for ack progress. Requires `hr.employee.read`; pass
 *  `enabled: false` when the caller lacks it so the screen doesn't 403 on mount. */
export function usePolicyEmployees(enabled: boolean) {
  return useEasybizModulesHrApiListEmployees({ query: { enabled } })
}
